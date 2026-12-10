import { TREE_DELETE_ACTION,TREE_DELETE_RESOURCE } from './branch-tree-owner-action.ts';
import { createHash } from 'node:crypto';
import {
  projectAppInspector, readAppInspectorBriefing, readAppInspectorTrace,
  type AppInspectorSourceCapture, type createNativeApplicationHost,
} from '@victframework/application';

import { chatActions } from './chat-management.ts';
import { versionActions } from './inline-version-actions.ts';

type InspectionHost = Pick<ReturnType<typeof createNativeApplicationHost>, 'current' | 'inspect'>;
type Current = NonNullable<ReturnType<InspectionHost['current']>>;

export interface NativeInspectionSelection {
  readonly appId: string;
  readonly appVersion: string;
  readonly releaseVersion: string;
  readonly generation: string;
}

export interface NativeInspectionInput {
  /** Trusted selected host; do not construct from request-supplied captures. */
  readonly host: InspectionHost;
  readonly expected: NativeInspectionSelection;
  /** Must only read checked paths inside the selected compiler source root. */
  readonly source: Omit<AppInspectorSourceCapture, 'state'> & { readonly state: 'saved' };
  readonly isOpen: () => boolean;
}

type NativeBriefing = Extract<ReturnType<typeof readAppInspectorBriefing>, { state: 'available' }>;

export type NativeInspectionResult =
  | { readonly state: 'stale' | 'unavailable' }
  | {
      readonly state: 'available';
      readonly selection: NativeInspectionSelection & {
        readonly assemblyVersion: string;
        readonly structureDigest: string;
      };
      readonly profiles: ReadonlyArray<{
        readonly id: string;
        readonly revision: string;
        readonly profileVersion: string;
        readonly activationVersion: string;
      }>;
      readonly draftSaveTrace?: ReturnType<typeof readAppInspectorTrace>;
      readonly chatActionTraces?: Partial<Record<keyof typeof chatActions,ReturnType<typeof readAppInspectorTrace>>>;
      readonly deleteOwnerCommand?:Readonly<{releaseVersion:string;resourceId:string;actionId:string;sourceStamp:string;effect:'irreversible';execution:'governed-owner-command'}>;
      readonly deleteActionTrace?:ReturnType<typeof readAppInspectorTrace>;
      readonly versionActionTraces?: Partial<Record<keyof typeof versionActions,ReturnType<typeof readAppInspectorTrace>>>;
      readonly coverage: ReadonlyArray<Pick<NativeBriefing['domains'][number], 'area' | 'coverage' | 'count'>>;
      readonly limits: {
        readonly browserUi: 'not-observed';
        readonly executedTurns: 'not-inspected';
      };
    };

const unavailable = () => ({ state: 'unavailable' } as const);
const stale = () => ({ state: 'stale' } as const);
const evidenceYamlSha=(capture:AppInspectorSourceCapture,file:string)=>capture.state==='saved'?capture.evidence.files.find(x=>x.file===file)?.sha256:undefined;
const fileLimit = 512 * 1024;
const captureLimit = 8 * 1024 * 1024;

function matches(current: Current, expected: NativeInspectionSelection): boolean {
  return current.generation === expected.generation &&
    current.releaseVersion === expected.releaseVersion &&
    current.plan.applicationId === expected.appId &&
    current.plan.applicationVersion === expected.appVersion;
}

/** Snapshot and verify only exact stamped YAML bytes; never project their text. */
function checkedSource(source: NativeInspectionInput['source']): AppInspectorSourceCapture | undefined {
  const { evidence } = source;
  if (source.state !== 'saved' || evidence.schema !== 'vict.composite-source-evidence@1' ||
      !evidence.files.length || evidence.files.length > 128) return;
  const byPath = new Map<string, string>();
  let size = 0;
  for (const { file, sha256 } of evidence.files) {
    if (!file.endsWith('.yaml') || file.length > 512 ||
        /[\\:\p{Cc}\p{Cf}\p{Surrogate}]/u.test(file) ||
        !file.split('/').every(part => part && part !== '.' && part !== '..') ||
        !/^[a-f0-9]{64}$/u.test(sha256) || byPath.has(file)) return;
    const bytes = source.readFile(file);
    if (typeof bytes !== 'string') return;
    const length = Buffer.byteLength(bytes);
    if (length > fileLimit || (size += length) > captureLimit ||
        createHash('sha256').update(bytes).digest('hex') !== sha256) return;
    byPath.set(file, bytes);
  }
  return { state: 'saved', evidence, readFile: path => byPath.get(path) };
}

/**
 * Read-only evidence of the exact running Stage 01 qualification assembly.
 * The caller must authorize access separately. This is not the browser UI map
 * or an execution receipt and never calls the host dispatcher.
 */
export async function inspectNativeQualification(input: NativeInspectionInput): Promise<NativeInspectionResult> {
  try {
    const { host, expected, source, isOpen } = input;
    if (!isOpen()) return unavailable();
    const before = host.current();
    if (!before) return unavailable();
    if (!matches(before, expected) || source.evidence.applicationVersion !== expected.appVersion) return stale();
    const assembly = before.assembly;
    if (!assembly || (assembly.schema !== 'vict.native-agent-application-assembly@1' &&
        assembly.schema !== 'vict.native-composed-application-assembly@1') ||
        assembly.appId !== expected.appId || assembly.applicationVersion !== expected.appVersion) return unavailable();

    const observed = await host.inspect();
    if (!isOpen()) return unavailable();
    const stillCurrent = () => {
      const current = host.current();
      return current !== undefined && matches(current, expected) &&
        current.plan === before.plan && current.assembly === assembly;
    };
    if (!stillCurrent()) return stale();
    if (!observed.ok) {
      return observed.code === 'CAPTURE_CHANGED' || observed.code === 'SOURCE_CONFLICT' ? stale() : unavailable();
    }
    const { artifact } = observed;
    if (artifact.appId !== expected.appId || artifact.snapshot.appVersion !== expected.appVersion ||
        artifact.snapshot.releaseVersion !== expected.releaseVersion || artifact.snapshot.freshness === 'stale') return stale();
    if (artifact.snapshot.origin !== 'installed' || artifact.snapshot.freshness !== 'current') return unavailable();

    const capture = checkedSource(source);
    if (!capture) return stale();
    const model = projectAppInspector({
      descriptionJson: JSON.stringify(artifact),
      source: capture,
      installed: {
        freshness: 'current',
        observedGeneration: before.generation,
        generation: expected.generation,
        releaseVersion: expected.releaseVersion,
        appVersion: expected.appVersion,
        structureDigest: artifact.structureDigest,
        assembly,
      },
    });
    const briefing = readAppInspectorBriefing({ state: 'allowed', model });
    if (!isOpen()) return unavailable();
    if (!stillCurrent()) return stale();
    if (briefing.state === 'stale') return stale();
    if (briefing.state !== 'available' || model.layers.installed.state !== 'current' ||
        model.layers.assembly.state !== 'matched' || model.layers.source.state !== 'matched') return unavailable();

    const profiles = assembly.agentActivations.map(({ id, revision, profileVersion, activationVersion }) =>
      ({ id, revision, profileVersion, activationVersion }));
    const agents = model.entities.filter(entity => entity.kind === 'agent');
    if (agents.length !== profiles.length || profiles.some(profile => !agents.some(entity =>
      entity.localId === profile.id && entity.revision === profile.revision &&
      entity.source.state === 'matched' && entity.assemblyFact?.kind === 'agent-profile' &&
      entity.assemblyFact.profileVersion === profile.profileVersion))) return unavailable();

    const draftNode=model.entities.find(entity=>entity.kind==='node'&&entity.localId==='save'&&
      entity.source.state==='matched'&&entity.source.span.file==='declarations/agent-draft.yaml');
    const draftSaveTrace=draftNode?readAppInspectorTrace({state:'allowed',model},draftNode.key,{direction:'downstream',depth:2}):undefined;
    const chatActionTraces:NonNullable<Extract<NativeInspectionResult,{state:'available'}>['chatActionTraces']>={};
    for(const name of Object.keys(chatActions) as (keyof typeof chatActions)[]){
      const action=model.entities.find(entity=>entity.kind==='action'&&entity.localId===chatActions[name]&&
        entity.source.state==='matched'&&entity.source.span.file==='declarations/chat-management.yaml');
      if(action)chatActionTraces[name]=readAppInspectorTrace({state:'allowed',model},action.key,{direction:'downstream',depth:2});
    }
    const versionActionTraces:NonNullable<Extract<NativeInspectionResult,{state:'available'}>['versionActionTraces']>={};
    for(const name of Object.keys(versionActions) as (keyof typeof versionActions)[]){
      const action=model.entities.find(entity=>entity.kind==='action'&&entity.localId===versionActions[name]&&
        entity.source.state==='matched'&&entity.source.span.file==='declarations/inline-versions.yaml');
      if(action)versionActionTraces[name]=readAppInspectorTrace({state:'allowed',model},action.key,{direction:'downstream',depth:2});
    }
    const deleteAction=model.entities.find(entity=>entity.kind==='action'&&entity.localId===TREE_DELETE_ACTION&&
      entity.source.state==='matched'&&entity.source.span.file==='declarations/archived-tree-delete.yaml');
    const deleteActionTrace=deleteAction?readAppInspectorTrace({state:'allowed',model},deleteAction.key,{direction:'downstream',depth:2}):undefined;
    const deleteTarget=deleteActionTrace?.state==='available'?deleteActionTrace.nodes.find(n=>n.kind==='resource'&&n.localId===TREE_DELETE_RESOURCE):undefined;
    const deleteFile=evidenceYamlSha(capture,'declarations/archived-tree-delete.yaml');
    const deleteOwnerCommand=deleteActionTrace?.state==='available'&&deleteAction&&deleteTarget&&deleteFile&&
      deleteActionTrace.edges.some(edge=>edge.from===deleteAction.key&&edge.to===deleteTarget.key&&edge.kind==='writes'&&
        edge.sources.some(source=>source.includes('native-owner-command')))
      ?{releaseVersion:expected.releaseVersion,resourceId:TREE_DELETE_RESOURCE,actionId:TREE_DELETE_ACTION,
        sourceStamp:'sha256:'+deleteFile,effect:'irreversible' as const,execution:'governed-owner-command' as const}:undefined;

    return {
      state: 'available',
      ...(deleteOwnerCommand?{deleteOwnerCommand,deleteActionTrace}:{}),
      ...(Object.keys(chatActionTraces).length?{chatActionTraces}:{}),
      ...(Object.keys(versionActionTraces).length?{versionActionTraces}:{}),
      ...(draftSaveTrace?{draftSaveTrace}:{}),
      selection: {
        appId: expected.appId, appVersion: expected.appVersion, releaseVersion: expected.releaseVersion,
        generation: expected.generation, assemblyVersion: assembly.assemblyVersion,
        structureDigest: briefing.source.structureDigest,
      },
      profiles,
      coverage: briefing.domains.map(({ area, coverage, count }) => ({ area, coverage, count })),
      limits: { browserUi: 'not-observed', executedTurns: 'not-inspected' },
    };
  } catch {
    // Dependency exceptions may contain paths, source or private state.
    return unavailable();
  }
}
