import type { AgentTurnAdmissionResolver, AgentTurnExecutor } from '@victframework/control';
import type { AgentTurnAdmissionBinding, AgentTurnFileRef } from '@victframework/runtime';

type Tool = AgentTurnAdmissionBinding['allowedTools'][number];

export interface SessionBinding {
  readonly id: string;
  readonly workspaceId: string;
  readonly threadId: string;
  readonly profileId: string;
  readonly responderRevision?: number;
  readonly activationRootId?: string;
}

export interface MountBinding {
  readonly applicationId: string;
  readonly applicationReleaseVersion: string;
  readonly releaseSelectionRevision: number;
  readonly agentActivations: readonly {
    readonly id: string;
    readonly profileVersion: string;
    readonly activationVersion: string;
  }[];
}

export interface OwnerSelection {
  readonly selectionId: string;
  readonly settingsRevision: string;
  readonly policyRevision: string;
  readonly profileId: string;
  readonly targetActivationVersion: string;
  readonly appliedInstructionsRevision?: number;
  /** Trusted owner settings require a new immutable activation, not a swap behind the parent. */
  readonly executionVariant?: true;
  readonly providerConnectionId: string;
  readonly providerId: string;
  readonly modelId: string;
  readonly behaviorMode: string;
  readonly requestedTools: readonly Tool[];
  readonly permittedTools: readonly Tool[];
}

type Request = Parameters<AgentTurnAdmissionResolver>[0];
type MaybePromise<T> = T | Promise<T>;

export interface ToriAdmissionInputs {
  /** Read the VICT host's actual selected native assembly, not a saved preference. */
  readMount(): MaybePromise<MountBinding | undefined>;
  /** Authorize this caller to use the exact private thread before exposing settings. */
  authorizeSession(actor: Request['actor'], threadId: string): MaybePromise<SessionBinding | undefined>;
  /** Resolve a single revision of trusted owner choices and effect policy. */
  readSelection(actor: Request['actor'], session: SessionBinding, selectionId?: string):
    MaybePromise<OwnerSelection | undefined>;
  /** Server-only eligibility for the exact user-selected file references. */
  admitFiles?(actor:Request['actor'],session:SessionBinding,choice:OwnerSelection,refs:readonly AgentTurnFileRef[]):MaybePromise<boolean>;
  /** Only trusted host composition; must not access credentials or dispatch. */
  resolveVariant?(input: Readonly<{
    session: SessionBinding;
    mount: MountBinding;
    choice: OwnerSelection;
    parent: MountBinding['agentActivations'][number];
  }>): MaybePromise<Readonly<{ agentProfileVersion: string; activationVersion: string }> | undefined>;
  /** Build the native Mastra executor using server-side credential routing and an exact tool subset. */
  prepareExecutor(binding: AgentTurnAdmissionBinding, session: SessionBinding):
    MaybePromise<AgentTurnExecutor | undefined>;
}

function copyTools(tools: readonly Tool[]): readonly Tool[] {
  return Object.freeze(tools.map(ref => Object.freeze({
    capabilityId: ref.capabilityId, capabilityRevision: ref.capabilityRevision
  })).sort((a,b) => toolKey(a).localeCompare(toolKey(b))));
}
function toolKey(tool: Tool): string {
  return JSON.stringify([tool.capabilityId,tool.capabilityRevision]);
}

function sameSession(a: SessionBinding, b: SessionBinding | undefined): boolean {
  return b !== undefined && a.id === b.id && a.workspaceId === b.workspaceId &&
    a.threadId === b.threadId && a.profileId === b.profileId && a.responderRevision === b.responderRevision &&
    a.activationRootId === b.activationRootId;
}

/**
 * Binds Tori-owned session and settings to the mounted VICT activation.
 * VICT remains responsible for durable turn admission, dispatch and effects.
 * A lost selection or changed grant fails closed, never redispatches or widens tools.
 */
export function createToriAdmissionResolver(inputs: ToriAdmissionInputs): AgentTurnAdmissionResolver {
  async function readBinding(request: Request, session: SessionBinding): Promise<AgentTurnAdmissionBinding | undefined> {
    const mount = await inputs.readMount();
    if (!mount || (request.selectors.applicationReleaseVersion !== undefined &&
        request.selectors.applicationReleaseVersion !== mount.applicationReleaseVersion) ||
        (request.selectors.expectedReleaseSelectionRevision !== undefined &&
         request.selectors.expectedReleaseSelectionRevision !== mount.releaseSelectionRevision)) return;

    // Snapshots are copied even when the backing port reuses mutable objects.
    const mountIdentity = {
      applicationId: mount.applicationId, applicationReleaseVersion: mount.applicationReleaseVersion,
      releaseSelectionRevision: mount.releaseSelectionRevision,
    };
    const candidates = mount.agentActivations.filter(a => a.id === (session.activationRootId ?? session.profileId))
      .map(a => Object.freeze({id:a.id,profileVersion:a.profileVersion,activationVersion:a.activationVersion}));
    const selected = await inputs.readSelection(request.actor, session, request.selectors.selectionId);
    const choice = selected && Object.freeze({
      ...selected, requestedTools: copyTools(selected.requestedTools), permittedTools: copyTools(selected.permittedTools),
    });
    if (!choice || choice.profileId !== session.profileId ||
        (request.selectors.selectionId !== undefined && request.selectors.selectionId !== choice.selectionId) ||
        (request.selectors.expectedSettingsRevision !== undefined &&
         request.selectors.expectedSettingsRevision !== choice.settingsRevision)) return;
    const exact = candidates.filter(a => a.activationVersion === choice.targetActivationVersion);
    if (exact.length !== 1 || !exact[0]) return;

    const fileRefs=request.selectors.fileRefs;
    if (fileRefs && (choice.requestedTools.length || !await inputs.admitFiles?.(request.actor,session,choice,fileRefs))) return;
    if (!fileRefs && (choice.selectionId.startsWith('file.')||choice.selectionId.startsWith('file-png.')||choice.selectionId.startsWith('file-pdf.'))) return;
    if (fileRefs && choice.selectionId.startsWith('wm.')) return;
    const allowedTools = choice.requestedTools;
    const permitted = new Set(choice.permittedTools.map(toolKey));
    const keys = allowedTools.map(toolKey);
    if (new Set(keys).size !== keys.length || keys.some(key => !permitted.has(key))) return;

    const parent = exact[0];
    let activation = { agentProfileVersion: parent.profileVersion, activationVersion: parent.activationVersion };
    if (choice.executionVariant === true) {
      const variant = await inputs.resolveVariant?.({
        session, mount: Object.freeze({ ...mountIdentity, agentActivations: Object.freeze(candidates) }),
        choice,
        parent,
      });
      if (!variant?.activationVersion || !variant.agentProfileVersion ||
          variant.activationVersion === parent.activationVersion || variant.agentProfileVersion === parent.profileVersion) return;
      activation = { agentProfileVersion: variant.agentProfileVersion, activationVersion: variant.activationVersion };
    }

    return Object.freeze({
      schema:'vict.agent-turn-admission@1', ...mountIdentity,
      selectionId:choice.selectionId, settingsRevision:choice.settingsRevision, policyRevision:choice.policyRevision,
      ...activation,
      providerConnectionId:choice.providerConnectionId, providerId:choice.providerId, modelId:choice.modelId,
      behaviorMode:choice.behaviorMode, allowedTools,
      ...(fileRefs?{fileRefs}:{}),
    });
  }
  return async request => {
    const authorized = await inputs.authorizeSession(request.actor, request.threadId);
    if (!authorized || authorized.threadId !== request.threadId) return;
    const session = Object.freeze({id:authorized.id,workspaceId:authorized.workspaceId,
      threadId:authorized.threadId,profileId:authorized.profileId,responderRevision:authorized.responderRevision,activationRootId:authorized.activationRootId});
    const binding = await readBinding(request, session);
    if (!binding) return;
    const executor = await inputs.prepareExecutor(binding, session);
    if (!executor || executor.agentProfileVersion !== binding.agentProfileVersion ||
        executor.activationVersion !== binding.activationVersion) return;
    // Credential resolution is asynchronous. Re-read authority and prereqs
    // before handing the immutable candidate to VICT.
    if (!sameSession(session, await inputs.authorizeSession(request.actor, request.threadId))) return;
    if (JSON.stringify(await readBinding(request, session)) !== JSON.stringify(binding)) return;
    return Object.freeze({ binding, executor });
  };
}
