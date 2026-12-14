import {selectedFormWrite,type ClaimedFormWrite} from './stage04-form-write.ts';
import {AsyncLocalStorage} from 'node:async_hooks';
import {isDeepStrictEqual} from 'node:util';
import { TREE_DELETE_ACTION,treeDeleteAuthoringContracts,treeDeleteContracts,type ArchivedTreeSelection,type createTreeDeleteBinding } from './branch-tree-owner-action.ts';
import { verifyDedicatedBranchTreeReview } from './dedicated-deletion-startup.ts';
import type { DedicatedDeletionStartupPermit } from './dedicated-deletion-startup.ts';
import { createHash, randomUUID } from 'node:crypto';
import { cpSync, lstatSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  computeReleaseVersion, createInMemoryApplicationData, createNativeApplicationHost, prepareNativeAgentApplicationAssembly,
  prepareNativeComposedApplicationAssembly, projectAppInspector,
  type ApplicationRenderer, type NativeApplicationMount, type ApplicationDataAdapter,
  type NativeActionRequest, type NativeActionResult, type NativeActor, type NativeAgentActionRegistration,
} from '@victframework/application';
import { defineContract } from '@victframework/contracts';
import { AgentTurnService } from '@victframework/control';
import {
  conversationIdForThreadId, mastraThreadIdForConversation, mastraResourceIdForActor, createMastraConversationBranchPort, createDedicatedMastraStore, createDeterministicOfflineModel,
  createGovernedMemoryDeletionPort, MastraConversationExportPort, MASTRA_ADAPTER_COMPATIBILITY,
  OFFLINE_MODEL_ID, OFFLINE_MODEL_PROVIDER, prepareMastraTurnExecutor, sanitizeCapabilityToolName,
  mastraProviderMeetsRequirements, type MastraProviderCapability,
  type GovernedSkill, type GovernedSkillPolicy, type InputValidationFeedbackPolicy,
  type MastraProductAgentConfig, type MastraTurnExecutorDeps, type PreparedMastraTurnExecutor,
} from '@victframework/mastra';
import { AgentProfileRegistry, AgentStreamHub, authenticatedActorContext } from '@victframework/runtime';
import { checked, scaffold } from '@victframework/scaffolder/composite';
import { AGENT_PROFILE_SCHEMA, APPLICATION_RELEASE_SCHEMA, defineCapability, type Contract } from '@victframework/sdk';
import { createSqliteAgentControlStores } from '@victframework/store-sqlite';
import { createToriAdmissionResolver, type ToriAdmissionInputs } from './admission.ts';
import { agentDraftButtonDescriptor, isPinnedAgentDraftButton } from './agent-draft-authoring.ts';
import { draftResource,makeNativeDraftAdapter,nativeDraftContracts,nativeDraftCompilerContracts } from './native-draft-save.ts';
import { composerOptionsDescriptor } from './composer-options-authoring.ts';
import { modelSelectorAuthoringDescriptor } from './model-selector-authoring.ts';
import { prepareExecutionVariant } from './execution-variant.ts';
import { openInlinePaths } from './inline-path-review.ts';
import { projectInlineVersions } from './inline-version-projection.ts';
import { createInlineVersionAdapter,VERSION_RESOURCE,VERSION_PERMISSION,versionAuthoringContracts,versionContracts } from './inline-version-actions.ts';
import { inspectNativeQualification } from './native-inspection.ts';
import { compileExtensionComposition, type ResolvedExtensionModule } from './extension-composition.ts';
import type {ExtensionDocumentSource} from '../extensions/ui-contract.ts';
import { openToriProductState } from './product-state.ts';
import { createProviderConnectionsPort } from './provider-connections.ts';
import { createProviderCapabilityProjection, type InstalledModelCapabilities } from './provider-capabilities.ts';
import { CHAT_RESOURCE, chatAuthoringContracts, chatContracts, CHAT_PERMISSION, createChatManagementAdapter } from './chat-management.ts';
import { conversationCompilerCatalog, conversationContracts, prepareInstalledConversation } from './installed-conversation.ts';
import { parse, stringify } from 'yaml';
import { createPlanModelSelection, type PlanSelectionScope } from './plan-model-selection.ts';
import type { WorkspaceModelSelection } from './workspace-projection.ts';
import type { ChatAccessChange,ChatAccessKind,ChatAccessView,ChatAccessItem } from '../browser/chat-access-port.ts';
import {createOrderedTurnTrace} from './ordered-turn-trace.ts';
import { createPlanSummaryPort } from './plan-summary-port.ts';
import {isStage04LiveQualificationForHost,stage04ProposalBinding,type Stage04LiveQualification} from '../stage04/live/host-qualification.ts';
import {stage04QualificationRoute} from '../stage04/live/proposal-permit.ts';
import {isIntegratedStage04Review} from '../stage04/builder/review.ts';
import type {Stage04ActivationInput} from '../stage04/operator/coordinator.ts';
import {stage04StandardZai} from './stage03-development-provider.ts';
import {pinChatWriteWorkflow,readChatWriteDecision,readClaimedChatWrite,syntheticChatWriteApprover,
  type ChatWriteAuthority,type ChatWriteInvocationContext,type ChatWriteRegistration,type SyntheticChatWriteOperator} from './stage04-chat-write.ts';
import type { ActivationManifest } from '@victframework/runtime';
import type { UiLocalStateDecl } from '@victframework/ui';
import type { AgentMutation } from '../settings/agent-management.ts';
import type { CredentialCheck, SettingsCatalog } from '../settings/owner-settings.ts';

const OFFLINE_AGENTS = Object.freeze([
  Object.freeze({ id:'tori', title:'Tori' }),
  Object.freeze({ id:'tori.reviewer', title:'Reviewer' }),
]);
const common = {
  instructions:{id:'tori.fixture.instructions',revision:'1'},
  memoryPolicy:{id:'tori.fixture.memory',revision:'1'},
};

type NativeModelFactory = MastraProductAgentConfig['modelFactory'];
type ModelPin = Parameters<NativeModelFactory>[0];
type Route = {
  readonly provider: string;
  readonly modelId: string;
  readonly connectionId: string;
  readonly createModel?: NativeModelFactory;
};

const offlineDeclarationDirectory = fileURLToPath(new URL('../../declaration/', import.meta.url));

function offlineSourceCapture(evidence:ReturnType<typeof checked>['sourceEvidence'],directory=offlineDeclarationDirectory){
  const root=realpathSync(directory);
  const permitted=new Set(evidence.files.map(source=>source.file));
  return {
    state:'saved' as const,evidence,
    readFile(file:string){
      if(!permitted.has(file)) return;
      const path=join(root,file);
      if(realpathSync(path)!==path) return;
      const stat=lstatSync(path);
      if(!stat.isFile() || stat.isSymbolicLink() || stat.size>512*1024) return;
      return readFileSync(path,'utf8');
    },
  };
}

/**
 * The temporary ChatGPT-plan probe is not the checked-in offline release.
 * Its exact route can only be known after the launcher verifies model consent.
 * Give the probe its own application identity and compile a separate declaration.
 */
function compilePlanQualification(directory:string, context:{appId:string; route:Route}) {
  const {appId,route}=context;
  const module='declarations/qualification.yaml';
  scaffold(directory,{
    app:{format:'vict-composite@1',app:{id:appId,name:'Tori ChatGPT plan qualification',revision:'1',composition:{}},modules:[module]},
    fragments:[[module,{
      id:'qualification',
      routes:[{id:'home',path:'/',screenId:'fixture'}],
      screens:[{id:'fixture',title:'Tori qualification fixture',layout:[]}],
      agents:[{schema:AGENT_PROFILE_SCHEMA,id:'tori',revision:'1',...common,
        modelProfile:{id:'qualification-model',revision:'1',provider:route.provider,routerModel:route.provider+'/'+route.modelId},
        generation:{},turnPolicy:{maxSteps:1,maxToolCalls:0,onLimit:'fail-closed'},adapter:MASTRA_ADAPTER_COMPATIBILITY}],
    }]],
  },{});
  return checked(directory,{});
}

const switchModels = Object.freeze(['switch-a','switch-b'] as const);
const switchRouteId = 'offline-switch-catalog';
const switchMode = 'offline-switch-no-tools';
const offlineInstructions = 'Synthetic qualification only. No live provider or external tools.';
const reviewerInstructions = 'Review the user-visible conversation. Identify gaps and suggest improvements.';

function createFixtureRegistry(instructions:string,toolQualification=false,sharedConversation=false,
  extensionCapabilities:readonly Readonly<{id:string;revision:string}>[]=[]){
  const registry=new AgentProfileRegistry(toolQualification||extensionCapabilities.length?{
    resolveCapabilityRevision:(id,revision)=>(toolQualification&&fixtureTools.some(tool=>tool.id===id&&tool.revision===revision))||
      extensionCapabilities.some(ref=>ref.id===id&&ref.revision===revision),
  }:undefined);
  registry.installArtifacts([
    {kind:'instructions',...common.instructions,text:instructions},
    {kind:'instructions',id:'tori.reviewer.instructions',revision:'1',text:reviewerInstructions},
    {kind:'memory-policy',...common.memoryPolicy,
      config:{lastMessages:sharedConversation?false:4,workingMemory:{enabled:false},semanticRecall:false}},
  ]);
  return registry;
}

const toolQualificationAppId='tori.stage01-governed-tool';
const toolInput=defineContract<unknown>({id:'tori.qualification.lookup-input',revision:'1',
  descriptiveJsonSchema:{type:'object',properties:{key:{type:'string'}},required:['key'],additionalProperties:false},
  parse(value){
    if(typeof value==='object'&&value!==null&&Object.keys(value).length===1&&'key' in value&&value.key==='test-record')
      return {ok:true,value:{key:value.key}};
    return {ok:false,issues:[{code:'invalid_value',path:'key',message:'Unknown synthetic fixture.'}]};
  },
});
const fixtureTool=defineCapability({id:'tori.qualification.lookup',revision:'1',effect:'read',input:toolInput,
  invoke:()=>({found:true}),
});
const withheldTool=defineCapability({id:'tori.qualification.withheld-lookup',revision:'1',effect:'read',input:toolInput,invoke:()=>({found:false})});
const fixtureTools=Object.freeze([fixtureTool,withheldTool]);
const toolGrant=Object.freeze(fixtureTools.map(tool=>Object.freeze({capabilityId:tool.id,capabilityRevision:tool.revision})));
const toolMode='synthetic-governed-read';
const chatMode='synthetic-chat-only';
const toolPrompt='Look up the synthetic record.';
const withheldPrompt='Try the withheld synthetic lookup.';
const toolAnswer='The synthetic record was found.';
const candidateAppId='tori.stage01-native-conversation';
const planCandidateAppId='tori.stage01-native-plan';
const planInstructions='You are Tori. Respond concisely to the owner. No external tools are enabled.';
const planScope:PlanSelectionScope=Object.freeze({ownerActorId:'tori.qualification.owner',profileId:'tori',behaviorMode:'qualification-no-tools'});
type PlanSelection=ReturnType<typeof createPlanModelSelection>;
type PlanSummary=Omit<Parameters<typeof createPlanSummaryPort>[0],'resolveWorkspaceId'>;
type CompileInput=Parameters<typeof checked>[1];

type NativeWorkspaceBuild = ReturnType<typeof checked>;
export interface NativeWorkspaceExtensionCandidate {
  readonly applicationId: string;
  readonly applicationVersion: string;
  readonly releaseVersion: string;
  readonly compositionVersion: string;
  readonly manifest: NativeApplicationMount['releaseManifest'];
}

type ExtensionRoute=Readonly<{routeId:string;providerId:string;modelId:string;endpoint?:string}>;
type ProviderRequirements=Readonly<{
  modelRouteSupported?(route:ExtensionRoute):boolean;
  requiredProviderCapabilities?:readonly MastraProviderCapability[];
}>;
export type ExtensionChatSubject=Readonly<{
  actorId:string;workspaceId:string;profileId:string;releaseVersion:string;selectionRevision:number;
}>;
type ExtensionChatInvocation=ExtensionChatSubject & Readonly<{
  sessionId:string;threadId:string;turnId:string;epoch?:string;signal?:AbortSignal;write?:ChatWriteAuthority;
}>;
export interface NativeWorkspaceChatTool extends ProviderRequirements {
  readonly actionId:string;
  readonly description:string;
  readonly input?:Contract;
  readonly origin?:Readonly<{id:string;title:string;version:string}>;
  /** Model-safe repair hints for this registered tool's typed input. */
  readonly inputValidationFeedback?:InputValidationFeedbackPolicy;
  /** Trusted host registration only. Reads remain the default; writes require native decision. */
  readonly write?:ChatWriteRegistration;
  /** Set only by the checked, installed record adapter in the integrated review workspace. */
  readonly ownerRecordApproval?:Readonly<{title:string}>;
  acceptResult?(subject:ExtensionChatInvocation,result:NativeActionResult):unknown|Promise<unknown>;
  /** Host-derived stable effect policy token; undefined means this tool cannot be admitted. */
  admissionEpoch?():string|undefined;
  eligible(subject:ExtensionChatSubject):Promise<boolean>;
  invoke(subject:ExtensionChatInvocation,input:unknown):NativeActionResult|Promise<NativeActionResult>;
}
export interface NativeWorkspaceChatSkill extends ProviderRequirements {
  readonly id:string;
  readonly manifestRevision:string;
  readonly skill:GovernedSkill;
  readonly origin?:Readonly<{id:string;title:string;version:string}>;
  admissionEpoch():string|undefined;
  eligible(subject:ExtensionChatSubject):Promise<boolean>;
}

function registeredChatTools(extensions:NativeWorkspaceExtensions|undefined){
  const tools=[...(extensions?.chatTool?[extensions.chatTool]:[]),...(extensions?.chatTools??[])];
  if(new Set(tools.map(tool=>tool.actionId)).size!==tools.length||tools.some(tool=>tool.actionId.length>128||!/^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+$/u.test(tool.actionId)||!tool.description.trim()))
    throw Error('TORI_EXTENSION_CHAT_TOOL_INVALID');
  return tools;
}

/** Host bootstrap only. No field or executable function here comes from HTTP or model input. */
export interface NativeWorkspaceExtensions {
  readonly modules: readonly ResolvedExtensionModule[];
  readonly catalog: Readonly<{
    contracts?:readonly unknown[];
    capabilities?:readonly unknown[];
    uiExtensions?:readonly unknown[];
  }>;
  readonly contracts: readonly Contract[];
  readonly contributionSetDigest: string;
  readonly workspaceDocuments?: readonly (ExtensionDocumentSource&{readonly extensionId:string})[];
  readonly extensionAgentTurns?: Readonly<{
    registrations: readonly NativeAgentActionRegistration<unknown>[];
    active():boolean;
    within<T>(run:()=>T):T;
  }>;
  /** A UI-visible, read-only qualification, never a fallback for unsupported route adapters. */
  readonly chatTool?:NativeWorkspaceChatTool;
  readonly chatTools?:readonly NativeWorkspaceChatTool[];
  readonly chatSkills?:readonly NativeWorkspaceChatSkill[];
  briefModelRouteSupported?(route:ExtensionRoute):boolean;
  prepareWorkflows(build: NativeWorkspaceBuild): Promise<Pick<NativeApplicationMount, 'workflows'|'runtime'> & {dispose?():void|Promise<void>}>;
  /** Optional preparation handoff before authority checks; allocating no host selection. */
  capturePrepared?(candidate:NativeWorkspaceExtensionCandidate):void|Promise<void>;
  /** Read exact durable owner-selected VICT record/occurrence. Must not select on behalf of the owner. */
  authorizeSelection(candidate: NativeWorkspaceExtensionCandidate): Promise<Readonly<{selectionRevision:number}>|undefined>;
  /** Recheck scope and effect grant for an already authenticated, trusted application context. */
  authorizeDispatch(input: Readonly<{
    request: NativeActionRequest;
    context: unknown;
    selectionRevision: number;
    releaseVersion: string;
  }>): Promise<NativeActor|undefined>;
}

async function compileNativeConversation(directory:string,authorizedPlan?:Route,toolQualification=false,shared=false,inlineReview=false,treeDelete=false,extensions?:NativeWorkspaceExtensions){
  const nativeDraft=shared;
  const {aiConversationAuthoringDescriptors}=await import('@victframework/ui-ai-svelte/authoring-metadata');
  const root=mkdtempSync(join(directory,'native-release-'));
  try {
    cpSync(join(offlineDeclarationDirectory,toolQualification?'app.synthetic-governed.yaml':nativeDraft?'app.native-agent-draft.yaml':'app.native-candidate.yaml'),join(root,'app.yaml'));
    cpSync(join(offlineDeclarationDirectory,'declarations'),join(root,'declarations'),{recursive:true});
    if(shared){
      const appFile=join(root,'app.yaml');
      const manifest=parse(readFileSync(appFile,'utf8'));
      manifest.modules.push('declarations/chat-management.yaml');
      if(inlineReview)manifest.modules.push('declarations/inline-versions.yaml');
      if(treeDelete)manifest.modules.push('declarations/archived-tree-delete.yaml');
      writeFileSync(appFile,stringify(manifest),'utf8');
    }
    if(authorizedPlan){
      // Only the selected, consented model is baked into this local parent release.
      // The installed stock Conversation module is byte-identical to the tracked file.
      const appFile=join(root,'app.yaml');
      const manifest=parse(readFileSync(appFile,'utf8'));
      manifest.app.id=planCandidateAppId;
      manifest.app.name='Tori Native ChatGPT plan qualification';
      manifest.modules=manifest.modules.filter((file:string)=>file!=='declarations/reviewer.yaml');
      writeFileSync(appFile,stringify(manifest),'utf8');
      const profileFile=join(root,'declarations','tori.yaml');
      const profileModule=parse(readFileSync(profileFile,'utf8'));
      const profile=profileModule.agents.find(({id}:{id:string})=>id===planScope.profileId);
      if(!profile)throw new Error('TORI_PLAN_DECLARATION_UNAVAILABLE');
      profile.modelProfile.provider=authorizedPlan.provider;
      profile.modelProfile.routerModel=authorizedPlan.provider+'/'+authorizedPlan.modelId;
      profileModule.purposes['agent:tori@1']='Render and run the primary Tori conversation through the authorized Mastra route.';
      writeFileSync(profileFile,stringify(profileModule),'utf8');
    }
    const chatRefs=registeredChatTools(extensions).map(tool=>({id:tool.actionId,revision:'1'}));
    if(chatRefs.length){
      const profileFile=join(root,'declarations','tori.yaml');
      const profileModule=parse(readFileSync(profileFile,'utf8'));
      const profile=profileModule.agents.find(({id}:{id:string})=>id==='tori');
      if(!profile||profile.capabilities?.length)throw new Error('TORI_EXTENSION_CHAT_PROFILE_INVALID');
      // Generated composition only: the installed native source pins include
      // the capability ceiling, not an instruction or a grant.
      profile.capabilities=chatRefs;
      // Existing workflow module may also declare the exact same capability.
      // These agent-tool references point to the installed workflow action IDs.
      profileModule.capabilityRefs=[...(profileModule.capabilityRefs??[]),...chatRefs];
      writeFileSync(profileFile,stringify(profileModule,{aliasDuplicateObjects:false}),'utf8');
    }
    const {documents}=parse(readFileSync(join(root,'declarations','conversation.yaml'),'utf8')) as {
      documents:readonly {id:string;revision:string;localState:Readonly<Record<string,UiLocalStateDecl>>}[];
    };
    const document=documents.find(item=>item.id==='tori.conversation'&&item.revision==='1');
    if(!document)throw new Error('TORI_NATIVE_DOCUMENT_UNAVAILABLE');
    const draftState=nativeDraft?parse(readFileSync(join(root,'declarations','agent-draft.yaml'),'utf8')).documents.find(
      (doc:{id:string;revision:string})=>doc.id==='tori.agent-draft'&&doc.revision==='1')?.localState as Readonly<Record<string,UiLocalStateDecl>>|undefined:undefined;
    if(nativeDraft&&!draftState)throw new Error('TORI_NATIVE_DRAFT_DOCUMENT_UNAVAILABLE');
    const catalog={...conversationCompilerCatalog,
      contracts:[...conversationCompilerCatalog.contracts,...(nativeDraft?nativeDraftCompilerContracts:[]),
        ...(shared?chatAuthoringContracts:[]),...(inlineReview?versionAuthoringContracts:[]),...(treeDelete?treeDeleteAuthoringContracts:[])],
      uiExtensions:[...aiConversationAuthoringDescriptors,modelSelectorAuthoringDescriptor,composerOptionsDescriptor,...(nativeDraft?[agentDraftButtonDescriptor]:[])],
      ...(toolQualification?{capabilities:[...conversationCompilerCatalog.capabilities,...toolGrant.map(ref=>({id:ref.capabilityId,revision:ref.capabilityRevision}))]}:{}),
    };
    const extensionDescriptors=(extensions?.catalog.uiExtensions??[]).filter(descriptor=>{
      if(!nativeDraft||!descriptor||typeof descriptor!=='object'||
        !('id' in descriptor)||descriptor.id!==agentDraftButtonDescriptor.id||
        !('revision' in descriptor)||descriptor.revision!==agentDraftButtonDescriptor.revision)return true;
      // Both documents share the already installed exact stock Button. Any
      // metadata disagreement is a qualification failure, not first-wins.
      if(!isPinnedAgentDraftButton(descriptor))throw new Error('TORI_EXTENSION_STOCK_BUTTON_DESCRIPTOR_DRIFT');
      return false;
    });
    const extensionBuild = extensions && compileExtensionComposition({
      baseRoot:root,modules:extensions.modules,catalog:{
        ...catalog,
        contracts:[...catalog.contracts,...extensions.catalog.contracts??[]],
        capabilities:[...catalog.capabilities,...extensions.catalog.capabilities??[],...chatRefs],
        uiExtensions:[...catalog.uiExtensions,...extensionDescriptors],
      },
    });
    const build=extensionBuild?.built??checked(root,catalog);
    const extensionSource=extensionBuild?({
      state:'saved',evidence:build.sourceEvidence,readFile:extensionBuild.readSource,
    } as const):undefined;
    const workspaceDocuments=new Map<string,Readonly<Record<string,UiLocalStateDecl>>>();
    for(const ref of extensions?.workspaceDocuments??[]){
      const source=extensions?.modules.find(row=>row.extensionId===ref.extensionId&&row.path===ref.module);
      const authored=source&&parse(source.source,{uniqueKeys:true,maxAliasCount:0}).documents?.find(
        (doc:{id:string;revision:string})=>doc.id===ref.id&&doc.revision===ref.revision);
      const key=ref.id+'@'+ref.revision;
      if(!authored||workspaceDocuments.has(key)||!build.plan.documentPlans?.[key])throw new Error('TORI_EXTENSION_DOCUMENT_UNAVAILABLE');
      workspaceDocuments.set(key,authored.localState??{});
    }
    return {root,build,localState:document.localState,draftState,extensionSource,chatRefs,workspaceDocuments};
  } finally {
    // Extension sources are in the immutable composer snapshot, not a working
    // directory which could be changed after approval.
    if(extensions)rmSync(root,{recursive:true,force:true});
  }
}

async function prepareMount(context:{
  sharedConversation?:boolean;
  appId:string; alias:string; agents:readonly {id:string; title:string}[];
  route:Route; instructions:string; build:ReturnType<typeof checked>;
  installed?:ReturnType<typeof prepareInstalledConversation>;
  toolQualification?:boolean;
  draftAdapter?:ApplicationDataAdapter;
  chatAdapter?:ReturnType<typeof createChatManagementAdapter>;
  versionAdapter?:ApplicationDataAdapter;
  ownerDelete?:ReturnType<typeof createTreeDeleteBinding>;
  extensions?:NativeWorkspaceExtensions;
  chatRefs?:readonly Readonly<{id:string;revision:string}>[];
  isOpen:()=>boolean;
  registerWorkflowCleanup:(dispose:()=>void|Promise<void>)=>void;
}) {
  const {appId,alias,agents,build,instructions,route,installed,extensions}=context;
  const {candidate,plan}=build;
  if(candidate.declaration.id!==appId || candidate.assembly.agents.length!==agents.length ||
    candidate.assembly.agents.some((profile,index)=>profile.id!==agents[index]?.id ||
      profile.modelProfile.provider!==route.provider || profile.modelProfile.routerModel!==route.provider+'/'+route.modelId ||
      profile.modelProfile.providerCredentialVar!==undefined) ||
    (!extensions&&(candidate.assembly.workflows.length || candidate.assembly.triggers.length)) ||
    (!installed&&(candidate.assembly.contractRefs.length || candidate.assembly.capabilityRefs.length))) {
    throw new Error('TORI_FIXTURE_DECLARATION_MISMATCH');
  }
  const refs=candidate.assembly.agents.map(({id,revision})=>({id,revision}));
  const registry=createFixtureRegistry(instructions,context.toolQualification,context.sharedConversation,context.chatRefs);
  const activations=candidate.assembly.agents.map(profile=>{
    registry.registerProfile(profile);
    return registry.activateAgentProfile({id:profile.id,revision:profile.revision});
  });
  const renderer:ApplicationRenderer={id:'tori.headless-fixture',revision:'1',supportedSurfaceRoles:[],
    render(){throw new Error('TORI_FIXTURE_HEADLESS');}};
  const fallback=createInMemoryApplicationData([]);
  const {draftAdapter,chatAdapter,versionAdapter}=context;
  const adapters=new Map([[draftResource,draftAdapter],[CHAT_RESOURCE,chatAdapter],[VERSION_RESOURCE,versionAdapter]]);
  const dataAdapter:ApplicationDataAdapter=versionAdapter||(draftAdapter&&chatAdapter)?{
    id:'tori.workspace.authoring-runtime',revision:'1',
    query:(request,authority)=>fallback.query(request,authority),
    mutate(request,authority){
      const adapter=adapters.get(request.resourceId);
      if(adapter)return adapter.mutate(request,authority);
      return Promise.resolve({ok:false,code:'TORI_NATIVE_RESOURCE_UNAVAILABLE',message:'Resource is unavailable.'});
    },
  }:draftAdapter??chatAdapter??fallback;
  const noWorkflow=async()=>{throw new Error('TORI_FIXTURE_WORKFLOW_DENIED');};
  const preparedWorkflows=extensions?await extensions.prepareWorkflows(build):undefined;
  if(preparedWorkflows?.dispose)context.registerWorkflowCleanup(preparedWorkflows.dispose.bind(preparedWorkflows));
  if(preparedWorkflows){
    const declared=candidate.assembly.workflows;
    const registered=preparedWorkflows.workflows;
    if(!installed || registered.length!==declared.length ||
       declared.some(({actionId,graph})=>registered.filter(row=>row.actionId===actionId&&row.graphId===graph.id).length!==1))
      throw new Error('TORI_EXTENSION_WORKFLOW_BINDING_MISMATCH');
  }
  const writeWorkflows=new Map<string,Awaited<ReturnType<typeof pinChatWriteWorkflow>>>();
  for(const ref of context.chatRefs??[]){
    const registration=preparedWorkflows?.workflows.find(({actionId})=>actionId===ref.id);
    const authored=candidate.assembly.workflows.find(({actionId})=>actionId===ref.id);
    const stored=registration&&await registration.catalog.get(registration.activationVersion);
    const canonical=stored?JSON.parse(stored.canonicalManifest) as ActivationManifest:undefined;
    const tool=registeredChatTools(extensions).find(tool=>tool.actionId===ref.id);
    const forTori=authored?.agent?.id==='tori'&&authored.agent.revision==='1';
    if(tool?.write){
      if(!forTori||!tool.admissionEpoch||tool.acceptResult)throw Error('TORI_EXTENSION_CHAT_WRITE_BINDING_MISMATCH');
      writeWorkflows.set(ref.id,pinChatWriteWorkflow(plan.actions[ref.id],registration,canonical,tool.write,tool.input));
    }else if(!forTori||!canonical?.bindings?.length||
      canonical.bindings.some(binding=>binding.effect!=='pure'&&binding.effect!=='read'))
      throw new Error('TORI_EXTENSION_CHAT_READ_BINDING_REQUIRED');
  }
  const extensionAgentActions:NativeAgentActionRegistration<unknown>[]=(extensions?.extensionAgentTurns?.registrations??[]).map(row=>{
    if(row.operation==='send')return {...row,start(input,authority,value){
      if(!isExtensionContext(value)||value.request.actionId!==row.actionId)throw new Error('TORI_EXTENSION_TURN_CONTEXT_DENIED');
      return row.start(input,authority,value.context);
    }};
    return {...row,cancel(input,authority,value){
      if(!isExtensionContext(value)||value.request.actionId!==row.actionId)throw new Error('TORI_EXTENSION_TURN_CONTEXT_DENIED');
      return row.cancel(input,authority,value.context);
    }};
  });
  const mount:NativeApplicationMount={
    deploymentRef:alias,plan,renderer,dataAdapter,contracts:installed?[...conversationContracts,
      ...(draftAdapter?nativeDraftContracts:[]),...(chatAdapter?chatContracts:[]),...(versionAdapter?versionContracts:[]),...(context.ownerDelete?treeDeleteContracts:[]),...(extensions?.contracts??[])]:[],
    workflows:preparedWorkflows?.workflows??[],
    ...(context.ownerDelete?{ownerCommands:[context.ownerDelete.registration]}:{}),
    ...(installed?{agentActions:[...installed.registrations,...extensionAgentActions]}:{}),
    releaseManifest:{schema:APPLICATION_RELEASE_SCHEMA,applicationId:appId,applicationRevision:candidate.declaration.revision,
      applicationVersion:plan.applicationVersion,renderer:{id:renderer.id,revision:renderer.revision},
      dataAdapter:{id:dataAdapter.id,revision:dataAdapter.revision},victCompatibility:'^0.1.0',
      activation:{kind:'policy',selection:'latest'}},
    runtime:preparedWorkflows?.runtime??{readSelection:noWorkflow,readActivationIdentity:noWorkflow},
  };
  const identityInputs={
    declaredAgentProfiles:refs,agentActivations:activations,
    contractRefs:candidate.assembly.contractRefs,capabilityRefs:candidate.assembly.capabilityRefs,
  };
  const prepared=extensions?prepareNativeComposedApplicationAssembly({
    ...identityInputs,mount,contributionSetDigest:extensions.contributionSetDigest,
    schedules:candidate.assembly.triggers,
    workflowAgents:candidate.assembly.workflows.flatMap(({actionId,agent})=>agent?[{actionId,agent}]:[]),
  }):prepareNativeAgentApplicationAssembly({mount,...identityInputs});
  const activation=prepared.releaseManifest.activation;
  const extensionCandidate=activation.kind==='references'?Object.freeze({
    applicationId:appId,applicationVersion:plan.applicationVersion,
    releaseVersion:computeReleaseVersion(prepared.releaseManifest),
    compositionVersion:activation.compositionVersion,manifest:prepared.releaseManifest,
  }):undefined;
  if(extensions&&!extensionCandidate)throw new Error('TORI_EXTENSION_NATIVE_COMPOSITION_REQUIRED');
  if(extensions&&extensionCandidate)await extensions.capturePrepared?.(extensionCandidate);
  const bootstrapProof=extensions&&extensionCandidate?await extensions.authorizeSelection(extensionCandidate):undefined;
  if(extensions&&(!bootstrapProof||!Number.isSafeInteger(bootstrapProof.selectionRevision)||bootstrapProof.selectionRevision<1))
    throw new Error('TORI_EXTENSION_SELECTION_UNVERIFIED');
  const selectionRevision=bootstrapProof?.selectionRevision??1;
  async function stillAuthorized():Promise<boolean>{
    if(!context.isOpen())return false;
    if(!extensions||!extensionCandidate)return !extensions;
    try {
      return (await extensions.authorizeSelection(extensionCandidate))?.selectionRevision===selectionRevision;
    } catch { return false; }
  }
  const chatWrites=new AsyncLocalStorage<Readonly<{actionId:string;actorId:string;input:unknown;authority:ChatWriteAuthority}>>();
  const extensionMarker=Symbol('tori-native-extension-dispatch');
  const actions=new Set([...candidate.assembly.workflows.map(workflow=>workflow.actionId),...extensionAgentActions.map(row=>row.actionId)]);
  type Wrapped=Readonly<{marker:symbol;request:NativeActionRequest;context:unknown;form?:ClaimedFormWrite}>;
  function isExtensionContext(context:unknown):context is Wrapped{
    return typeof context==='object'&&context!==null&&(context as Partial<Wrapped>).marker===extensionMarker;
  }
  type ConversationContext=Parameters<NonNullable<typeof installed>['authorize']>[0];
  type OwnerContext=Parameters<NonNullable<typeof context.ownerDelete>['authorize']>[0];
  const host=createNativeApplicationHost<ConversationContext|OwnerContext|Wrapped>({
    appId,alias,graphIds:mount.workflows.map(({graphId})=>graphId),
    authorize:extensions?async(context)=>{
      if(!await stillAuthorized())return;
      if(isExtensionContext(context)){
        const request=context.request;
        if(!actions.has(request.actionId))return;
        const scoped=chatWrites.getStore(),form=context.form;
        const isChatRegistered=writeWorkflows.has(request.actionId);
        // Chat registration does not remove the separately authenticated
        // explicit form action. Neither origin can satisfy the other.
        if(form&&scoped)return;
        if(isChatRegistered&&!form&&(!scoped||scoped.actionId!==request.actionId||
          !isDeepStrictEqual(request.input,scoped.input)||!await scoped.authority.authorizes()))return;
        const actor=await extensions.authorizeDispatch({
          request,context:form?form.context:context.context,selectionRevision,releaseVersion:extensionCandidate!.releaseVersion,
        });
        if(!actor||(!form&&isChatRegistered&&scoped?.actorId!==actor.actor)||!await stillAuthorized())return;
        if(form&&(!await form.authorizes(request,{release:extensionCandidate!.releaseVersion,
          occurrence:selectionRevision,actorId:actor.actor})||!await stillAuthorized()))return;
        return actor;
      }
      return installed?.authorize(context as ConversationContext);
    }:installed?(value)=>installed.authorize(value as ConversationContext):()=>undefined,
    ...(context.ownerDelete?{authorizeOwnerCommand:extensions?async(value)=>{
      if(!await stillAuthorized())return;
      return context.ownerDelete!.authorize(value as OwnerContext);
    }:(value)=>context.ownerDelete!.authorize(value as OwnerContext)}:{}),
  });
  const selection=await host.publish(prepared,null);
  if(extensionCandidate&&(selection.releaseVersion!==extensionCandidate.releaseVersion||!await stillAuthorized()))
    throw new Error('TORI_EXTENSION_SELECTION_UNVERIFIED');
  const extensionHost=extensionCandidate&&Object.freeze({
    current:host.current,
    async dispatch(request:NativeActionRequest,context:unknown):Promise<NativeActionResult>{
      if(!actions.has(request.actionId))return {ok:false,code:'TORI_EXTENSION_ACTION_UNAVAILABLE',message:'Unavailable extension action.'};
      const token=selectedFormWrite(context),form=token?.(request);
      if(token&&!form)return {ok:false,code:'TORI_EXTENSION_ACTION_UNAVAILABLE',message:'Form dispatch is stale.'};
      try{return await host.dispatch(request,{marker:extensionMarker,request,context,...(form?{form}:{})});}
      finally{form?.close();}
    },
  });
  return {
    host,selection,selectionRevision,activations,extensionHost,extensionCandidate,stillAuthorized,writeWorkflows,
    withinChatWrite<T>(scope:Readonly<{actionId:string;actorId:string;input:unknown;authority:ChatWriteAuthority}>,run:()=>T){
      return chatWrites.run(scope,run);
    },
    installedConversation:installed?.bind(host),nativeDraft:installed?.bindDraft(host),
  };
}

export interface FixtureMessage {
  readonly replyToRun?: string;
  readonly id:string;
  readonly role:'user'|'assistant';
  readonly text:string;
  readonly author?:string;
  readonly completion?:'provider-output-limit'|'provider-stream-dropped';
}

type InlineVersionReview=true|'approved-development-glm'|'guarded-synthetic-fresh'|'guarded-synthetic-reopen'|'guarded-owner-local-settings'|'stage04-owner-catalog';

interface RuntimeOptions {
  readonly directory:string;
  readonly vaultKey:Uint8Array;
  readonly extensions?:NativeWorkspaceExtensions;
  /** In-process disposable coordinator only; no browser or extension may supply it. */
  readonly syntheticChatWriteOperator?:SyntheticChatWriteOperator;
  readonly ownerBuilderPreparation?:true;
  readonly stage04LiveQualification?:Stage04LiveQualification;
  /** Host-only proof of a fresh integrated review workspace for the standard API. */
  readonly stage04StandardZaiReview?:Stage04ActivationInput;
  readonly stage04OwnerCatalogReview?:Stage04ActivationInput;
  readonly dedicatedDeletionStartup?:DedicatedDeletionStartupPermit;
  readonly guardedTreeDelete?:Readonly<{mode:'initialize-fresh'|'reopen-existing';binding:ReturnType<typeof createTreeDeleteBinding>;developmentGlm?:true;ownerLocalSettings?:true}>;
  /** Synthetic test barrier. The actual turn cancellation signal must reach the model. */
  readonly beforeStream?:(profileId:string,signal:AbortSignal|undefined)=>Promise<void>;
}

/** Explicit local fixture only: no external provider or tools. */
export function openNativeFixture(options:RuntimeOptions) {
  return openQualificationRuntime(options, {
    provider:OFFLINE_MODEL_PROVIDER,modelId:OFFLINE_MODEL_ID,connectionId:'fixture.offline',
  });
}

/**
 * One local text-only native qualification profile. The trusted launcher must
 * first verify app-specific plan consent and model availability. No fixture
 * fallback, no token in the declaration or settings, and no second agent loop.
 */
export function openNativeChatGPTPlanQualification(options:Omit<RuntimeOptions,'beforeStream'> & {
  readonly modelId:string; readonly createModel:NativeModelFactory;
}) {
  if(!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}$/.test(options.modelId) ||
     typeof options.createModel !== 'function') throw new Error('TORI_PLAN_MODEL_NOT_APPROVED');
  return openQualificationRuntime(options,{
    provider:'openai-chatgpt-plan',modelId:options.modelId,connectionId:'qualification.chatgpt-plan',
    createModel:options.createModel,
  });
}

/** Offline only: two deliberate synthetic identities, no provider calls or live fallback. */
export async function openNativeModelSwitchQualification(options:RuntimeOptions & {
  readonly observeDispatch?:(modelId:string)=>void;
}) {
  const runtime=await openQualificationRuntime(options,{
    provider:OFFLINE_MODEL_PROVIDER,modelId:OFFLINE_MODEL_ID,connectionId:'fixture.offline',
  },{observeDispatch:options.observeDispatch});
  if(!runtime.modelSwitch) throw new Error('TORI_SWITCH_QUALIFICATION_UNAVAILABLE');
  return {...runtime, modelSwitch:runtime.modelSwitch};
}

/** Product-shape local qualification through the declared Conversation, without live credentials. */
export function openNativeConversationQualification(options:RuntimeOptions){
  return openQualificationRuntime(options,{
    provider:OFFLINE_MODEL_PROVIDER,modelId:OFFLINE_MODEL_ID,connectionId:'fixture.offline',
  },undefined,true);
}

/** Opt-in, no-network qualification through the ordinary native Conversation. */
export function openNativeGovernedToolQualification(options:RuntimeOptions){
  return openQualificationRuntime(options,{
    provider:OFFLINE_MODEL_PROVIDER,modelId:OFFLINE_MODEL_ID,connectionId:'fixture.offline',
  },{ownerConfig:{modeId:chatMode,adapters:[{
    routeId:'synthetic-governed-only',providerId:OFFLINE_MODEL_PROVIDER,models:[{id:OFFLINE_MODEL_ID}],
    async probe(_id,secret){return secret==='synthetic-fixture-credential'?'passed':'invalid-credential';},
    prepare(modelId,secret){
      if(secret!=='synthetic-fixture-credential')throw new Error('TORI_QUALIFICATION_CREDENTIAL_INVALID');
      const offline=createDeterministicOfflineModel({script:new Proxy(Object.create(null),{
        get:(_target,key)=>key===withheldPrompt?
          {kind:'tool-call',toolName:sanitizeCapabilityToolName(withheldTool.id),args:{key:'test-record'},thenText:'The synthetic lookup attempt ended.'}:
          key===toolPrompt?
          {kind:'tool-call',toolName:sanitizeCapabilityToolName(fixtureTool.id),args:{key:'test-record'},thenText:toolAnswer}:
          {kind:'text',text:'Synthetic chat-only reply.'},
      })});
      return {...offline,modelId};
    },
  }]}},true,undefined,undefined,true);
}

/** The caller owns app-specific consent; only a sanitized catalog and bound factory enter here. */
export function openNativePlanConversationQualification(options:RuntimeOptions & {
  readonly planSelection:PlanSelection;
  readonly providerSummary?:PlanSummary;
}){
  const selection=options.planSelection;
  const active=selection.parent(planScope);
  return openQualificationRuntime(options,{
    provider:active.route.providerId,modelId:active.route.modelId,connectionId:active.route.providerConnectionId,
    createModel:pin=>selection.prepareModel(active,pin),
  },undefined,true,selection,options.providerSummary);
}

export function makeToriPlanSelection(options:Omit<Parameters<typeof createPlanModelSelection>[0],'scope'>){
  return createPlanModelSelection({...options,scope:planScope});
}

type OwnerProviderAdapter = Readonly<{
  routeId:string;
  providerId:string;
  label?:string;
  probesWithModel?:boolean;
  normalizeEndpoint?:(input:string)=>string;
  authorization?:'sign-in';
  models:SettingsCatalog['routes'][number]['models'];
  describeModel?(modelId:string):InstalledModelCapabilities|undefined;
  probe(modelId:string,secret:string,endpoint?:string):Promise<CredentialCheck>;
  prepare(modelId:string,secret:string,pin:ModelPin,endpoint?:string,authorizes?:()=>Promise<boolean>):
    ReturnType<NativeModelFactory>|Promise<ReturnType<NativeModelFactory>>;
}>;

/** Host-only registered adapters. A UI request selects IDs, not executable
 * adapters or endpoints. The tracked declaration is never rewritten per connection. */
export function openOwnerConfiguredNativeConversation(options:RuntimeOptions & {
  adapters:readonly OwnerProviderAdapter[];
  modeId:string;
  providerApprovedSummary?:PlanSummary;
  nativeThinking?:PlanSummary;
  sharedConversation?:boolean;
  experimentalInlineVersionReview?:InlineVersionReview;
}){
  const seen=new Set<string>();
  for(const adapter of options.adapters){
    if(!adapter.routeId || !adapter.providerId || seen.has(adapter.routeId) ||
      typeof adapter.prepare!=='function'||typeof adapter.probe!=='function')
      throw new Error('TORI_PROVIDER_ADAPTER_REGISTRY_INVALID');
    seen.add(adapter.routeId);
  }
  return openQualificationRuntime(options,{
    provider:OFFLINE_MODEL_PROVIDER,modelId:OFFLINE_MODEL_ID,connectionId:'fixture.offline',
  },{ownerConfig:{adapters:Object.freeze(options.adapters.map(adapter=>Object.freeze({...adapter,
    models:Object.freeze(adapter.models.map(model=>Object.freeze({id:model.id}))),
  }))),modeId:options.modeId,sharedConversation:options.sharedConversation,experimentalInlineVersionReview:options.experimentalInlineVersionReview}},true,undefined,options.providerApprovedSummary,false,options.nativeThinking);
}

/** No provider network access; exercises the same host registry as the ordinary route. */
export function openNativeProviderConfigurationQualification(options:RuntimeOptions){
  return openOwnerConfiguredNativeConversation({...options,modeId:switchMode,adapters:[{
    routeId:switchRouteId,providerId:OFFLINE_MODEL_PROVIDER,models:switchModels.map(id=>({id})),
    async probe(_id,secret){return secret==='synthetic-fixture-credential'?'passed':'invalid-credential';},
    prepare(modelId,secret){
      if(secret!=='synthetic-fixture-credential') throw new Error('TORI_QUALIFICATION_CREDENTIAL_INVALID');
      const response={kind:'text' as const,text:'Synthetic reply from '+modelId};
      const offline=createDeterministicOfflineModel({script:new Proxy(Object.create(null),{get:()=>response})});
      return {...offline,modelId};
    },
  }]});
}

async function openQualificationRuntime(options:RuntimeOptions,route:Route,switchProof?:{
  readonly ownerConfig?:Readonly<{adapters:readonly OwnerProviderAdapter[];modeId:string;sharedConversation?:boolean;experimentalInlineVersionReview?:InlineVersionReview}>;
  readonly observeDispatch?: (modelId:string)=>void;
},nativeConversation=false,liveSelection?:PlanSelection,summary?:PlanSummary,toolQualification=false,nativeThinking?:PlanSummary){
  const plan=route.createModel!==undefined;
  if(options.extensions&&(!nativeConversation||plan||toolQualification||!switchProof?.ownerConfig))
    throw new Error('TORI_EXTENSION_WORKSPACE_UNAVAILABLE');
  if(plan && switchProof) throw new Error('TORI_SWITCH_QUALIFICATION_DENIED');
  const agents=plan?OFFLINE_AGENTS.slice(0,1):OFFLINE_AGENTS;
  const appId=toolQualification?toolQualificationAppId:liveSelection?planCandidateAppId:plan?'tori.stage01-plan-qualification':nativeConversation?candidateAppId:'tori.stage01-fixture';
  const ownerId=plan?'tori.qualification.owner':nativeConversation?'tori.native.owner':'tori.fixture.owner';
  const database=plan?'plan-control.sqlite':switchProof?'switch-control.sqlite':'fixture-control.sqlite';
  const ownerConfig=switchProof?.ownerConfig;
  const syntheticOperator=options.syntheticChatWriteOperator;
  const stage04Qualification=options.stage04LiveQualification;
  if(options.ownerBuilderPreparation&&(syntheticOperator||stage04Qualification||plan||toolQualification||!ownerConfig?.sharedConversation))
    throw Error('TORI_OWNER_BUILDER_PREPARATION_UNAVAILABLE');
  const builderApprover='tori.local.builder-preparation-approver';
  if(stage04Qualification&&(!isStage04LiveQualificationForHost(stage04Qualification)||syntheticOperator||plan||toolQualification||
    options.guardedTreeDelete||options.dedicatedDeletionStartup||!ownerConfig?.sharedConversation||
    ownerConfig.experimentalInlineVersionReview!=='approved-development-glm'||ownerConfig.adapters.length!==1||
    ownerConfig.adapters[0]?.routeId!==stage04QualificationRoute.routeId||
    ownerConfig.adapters[0]?.providerId!==stage04QualificationRoute.providerId||ownerConfig.adapters[0]?.models.length!==1||
    ownerConfig.adapters[0]?.models[0]?.id!==stage04QualificationRoute.modelId))
    throw Error('TORI_STAGE04_QUALIFICATION_DENIED');
  if(syntheticOperator&&(!ownerConfig?.adapters.length||ownerConfig.adapters.some(a=>a.providerId!==OFFLINE_MODEL_PROVIDER)||
    options.guardedTreeDelete||options.dedicatedDeletionStartup||plan||toolQualification))
    throw Error('TORI_SYNTHETIC_WRITE_OPERATOR_OFFLINE_ONLY');
  const shared=ownerConfig?.sharedConversation===true;
  const inlineReview=ownerConfig?.experimentalInlineVersionReview!==undefined;
  const glmReview=ownerConfig?.experimentalInlineVersionReview==='approved-development-glm';
  const guardedOwnerLocal=ownerConfig?.experimentalInlineVersionReview==='guarded-owner-local-settings';
  const cumulativeCatalog=ownerConfig?.experimentalInlineVersionReview==='stage04-owner-catalog';
  const catalogReview=options.stage04OwnerCatalogReview;
  const catalogArchive=cumulativeCatalog&&!!options.guardedTreeDelete&&!!options.dedicatedDeletionStartup;
  if(cumulativeCatalog!==!!catalogReview||catalogReview&&(
    !options.ownerBuilderPreparation||!catalogArchive&&!!(options.guardedTreeDelete||options.dedicatedDeletionStartup)||
    !isIntegratedStage04Review(catalogReview,options.directory)))throw Error('TORI_STAGE04_OWNER_CATALOG_REVIEW_REQUIRED');
  const ownerLocal=guardedOwnerLocal||cumulativeCatalog;
  if((guardedOwnerLocal||catalogArchive)!==(options.guardedTreeDelete?.ownerLocalSettings===true))throw Error('TORI_GUARDED_NATIVE_ARCHIVE_UNAVAILABLE');
  const guardedInline=ownerConfig?.experimentalInlineVersionReview==='guarded-synthetic-fresh'?'initialize-fresh':
    ownerConfig?.experimentalInlineVersionReview==='guarded-synthetic-reopen'?'reopen-existing':undefined;
  if(options.guardedTreeDelete&&(!inlineReview||glmReview!==(options.guardedTreeDelete.developmentGlm===true)||guardedInline||!options.dedicatedDeletionStartup||
     !verifyDedicatedBranchTreeReview(options.directory,options.dedicatedDeletionStartup)))throw Error('TORI_GUARDED_NATIVE_ARCHIVE_UNAVAILABLE');
  const standardReview=options.stage04StandardZaiReview;
  const standardAdapter=ownerConfig?.adapters[0];
  const standardZai=!!standardReview&&glmReview&&options.ownerBuilderPreparation===true&&
    !options.guardedTreeDelete&&!options.dedicatedDeletionStartup&&isIntegratedStage04Review(standardReview,options.directory)&&
    ownerConfig?.adapters.length===1&&standardAdapter?.routeId===stage04StandardZai.routeId&&
    standardAdapter.providerId===stage04StandardZai.providerId&&standardAdapter.models.length===1&&
    standardAdapter.models[0]?.id===stage04StandardZai.modelId;
  if(standardReview&&!standardZai)throw Error('TORI_STAGE04_STANDARD_ZAI_REVIEW_REQUIRED');
  if(inlineReview&&(!shared||!ownerConfig?.adapters.length||!standardZai&&ownerConfig.adapters.some(adapter=>ownerLocal?adapter.providerId===OFFLINE_MODEL_PROVIDER:glmReview?(adapter.routeId!=='mastra-api:zai-coding-plan'||adapter.models.length!==1||adapter.models[0]?.id!=='glm-5.3-flash'):adapter.providerId!==OFFLINE_MODEL_PROVIDER)))
    throw new Error('TORI_INLINE_REVIEW_OFFLINE_ONLY');
  const guardedMode=options.guardedTreeDelete?.mode??guardedInline;
  const adapters=new Map(ownerConfig?.adapters.map(adapter=>[adapter.routeId,adapter] as const));
  const modeId=ownerConfig?.modeId??switchMode;
  const activeInstructions=ownerConfig
    ? options.extensions?.chatTools?.some(tool=>tool.acceptResult)
      ? 'You are Tori. Respond concisely to the owner. Claim that an interactive card is shown only if a tool in this turn reports offered: true. If the owner asks for an interactive choice and no card was offered, say the card is unavailable and offer a plain-text alternative. Do not mention cards in unrelated replies. If a card was offered, point to the card and do not invent or replace its options.'
      : planInstructions
    : offlineInstructions;
  const product:ReturnType<typeof openToriProductState>=openToriProductState({directory:options.directory,vaultKey:options.vaultKey,
    ...(cumulativeCatalog?{governedChatAccess:true as const}:{}),
    ownerActorId:ownerId,sharedConversation:shared,...(ownerLocal||glmReview?{retainDisplayDiagnostics:true as const}:{}),dedicatedDeletionStartup:options.dedicatedDeletionStartup,...(options.guardedTreeDelete?{guardedBranchTreeReview:true as const}:{}),catalog:switchProof?{
      routes:ownerConfig?ownerConfig.adapters.map(({routeId,models,label,probesWithModel,normalizeEndpoint})=>({id:routeId,models,label,probesWithModel,customEndpoint:!!normalizeEndpoint})):
        [{id:switchRouteId,models:switchModels.map(id=>({id}))}],
      modes:[{id:modeId,capabilities:[]},...(toolQualification?[{id:toolMode,capabilities:toolGrant}]:[])],
    }:{routes:[],modes:[]},
    ...(ownerConfig?{normalizeEndpoint(routeId,input){
      const normalize=adapters.get(routeId)?.normalizeEndpoint;
      if(!normalize)throw new Error('TORI_SELECTION_UNAVAILABLE');
      return normalize(input);
    },async probe({credentialRef,routeId,modelId,endpoint}){
      const adapter=adapters.get(routeId);
      if(!adapter||(adapter.normalizeEndpoint?!endpoint:!adapter.models.some(model=>model.id===modelId))) return 'unsupported';
      try{
        const credential=await product.credentials.get(credentialRef);
        return credential===undefined?'invalid-credential':await adapter.probe(modelId,credential,endpoint);
      }
      catch{return 'unavailable';}
    }}:{}),
  });
  let closed=false;
  let workflowCleanup:(()=>void|Promise<void>)|undefined;
  let control:ReturnType<typeof createSqliteAgentControlStores>|undefined;
  let memory:Awaited<ReturnType<typeof createDedicatedMastraStore>>|undefined;
  let writeDraft:Parameters<typeof makeNativeDraftAdapter>[0]['write']|undefined;
  const sessionUses=new Set<string>();
  let mutateOwnerChat:((input:import('../workspace/store.ts').ChatMetadataMutation)=>boolean)|undefined;
  let branchPaths:ReturnType<typeof openInlinePaths>|undefined;
  try {
    const generated=nativeConversation?await compileNativeConversation(options.directory,liveSelection?route:undefined,toolQualification,shared,inlineReview,options.guardedTreeDelete!==undefined,options.extensions):undefined;
    const build=generated?.build??(plan
      ?compilePlanQualification(mkdtempSync(join(options.directory,'native-release-')),{appId,route})
      :checked(offlineDeclarationDirectory,{}));
    const source=generated?.extensionSource??(plan&&!generated?undefined:offlineSourceCapture(build.sourceEvidence,generated?.root));
    const inline=inlineReview?createInlineVersionAdapter(ownerId):undefined;
    const installed=generated?prepareInstalledConversation({localState:generated.localState,draftState:generated.draftState,inline,async readActor(){
      const record=await control?.actors.get(ownerId);
      const actor=authenticatedActorContext(record,ownerId);
      return {actor:actor.actorId,permissions:[...actor.scopes,...(shared?[CHAT_PERMISSION]:[]),...(inline?[VERSION_PERMISSION]:[])]};
    }}):undefined;
    const native=await prepareMount({
      appId,alias:plan?'tori-local-plan-qualification':'tori-local-native-fixture',
      agents,route,build,installed,toolQualification,extensions:options.extensions,chatRefs:generated?.chatRefs,isOpen:()=>!closed,registerWorkflowCleanup:dispose=>{workflowCleanup=dispose;},sharedConversation:shared,versionAdapter:inline?.adapter,ownerDelete:options.guardedTreeDelete?.binding,instructions:plan?planInstructions:activeInstructions,
      ...(generated?.draftState?{draftAdapter:makeNativeDraftAdapter({ownerActorId:ownerId,async write(input){
        if(!writeDraft)throw new Error('TORI_NATIVE_DRAFT_UNAVAILABLE');return writeDraft(input);
      }})}:{}),
      ...(shared?{chatAdapter:createChatManagementAdapter({ownerActorId:ownerId,
        canMutate:id=>!sessionUses.has(id),mutate:input=>mutateOwnerChat?.(input)===true})}:{}),
    });
    const controlPath=join(options.directory,database);
    const previous=lstatSync(controlPath,{throwIfNoEntry:false});
    if(previous && (!previous.isFile() || previous.isSymbolicLink())) throw new Error('TORI_FIXTURE_STATE_DENIED');
    const stores=control=createSqliteAgentControlStores({path:controlPath});
    const week=7*24*60*60*1000;
    const dedicated=memory=await createDedicatedMastraStore({
      dataDir:options.directory,...(guardedMode?{experimentalGuardedConversationTree:guardedMode}:inlineReview?{experimentalConversationBranches:true as const}:{}),retention:{messagesMaxAgeMs:week,threadsMaxAgeMs:week,spansMaxAgeMs:week},
    });
    const {coordinator:threadCoordinator}=createGovernedMemoryDeletionPort({store:dedicated.store,actorId:ownerId});
    const exportPort=new MastraConversationExportPort({store:dedicated.store,actorId:ownerId,threadCoordinator,includeCompletionState:true,includeSharedConversationIdentity:shared});
    const actorRecord={actorId:ownerId,status:'active' as const,roles:[],createdAt:Date.now(),
      scopes:nativeConversation?['agent.turn.start','agent.turn.cancel','run.read',...(options.guardedTreeDelete?[TREE_DELETE_ACTION]:[])]:['agent.turn.start','run.read']};
    const existingActor=await stores.actors.get(ownerId);
    if(!existingActor) await stores.actors.upsert(actorRecord);
    const actor=authenticatedActorContext(await stores.actors.get(ownerId),ownerId);
    if(options.guardedTreeDelete&&!actor.scopes.includes(TREE_DELETE_ACTION))throw Error('TORI_GUARDED_NATIVE_ARCHIVE_UNAVAILABLE');
    if(syntheticOperator&&native.writeWorkflows.size)await stores.actors.upsert({
      actorId:syntheticChatWriteApprover,roles:['approver'],scopes:[],status:'active',createdAt:Date.now(),
    });
    const ownerBuilderPreparation=options.ownerBuilderPreparation&&(native.writeWorkflows.has(stage04ProposalBinding.action)||
      options.extensions?.chatTools?.some(tool=>tool.ownerRecordApproval&&native.writeWorkflows.has(tool.actionId)));
    if(ownerBuilderPreparation)await stores.actors.upsert({actorId:builderApprover,roles:['approver'],scopes:[],status:'active',createdAt:Date.now()});
    const owner=product.forOwner(actor);
    const visibleSession=(id:string)=>!options.dedicatedDeletionStartup||owner.listSessions().some(row=>row.id===id);
    const management=owner.profiles?.();
    const profileUses=new Map<string,number>();
    mutateOwnerChat=input=>!!owner.mutateChatMetadata(input);
    function editable(id:string){if(profileUses.has(id))throw new Error('TORI_AGENT_BUSY');}
    if(switchProof&&!switchProof.ownerConfig){
      let settings=await owner.settings.view();
      if(settings.connections.length===0){
        // Literal test sentinel, never fetched or submitted as a credential.
        settings=await owner.settings.add(settings.revision,{
          label:'Synthetic switch qualification',routeId:switchRouteId,modelIds:[...switchModels],
        },'synthetic-vault-sentinel');
        settings=await owner.settings.setEnabled(settings.revision,settings.connections[0]!.id,true);
      }
      if(!settings.defaultSelection){
        await owner.settings.setDefault(settings.revision,{
          connectionId:settings.connections[0]!.id,modelId:switchModels[0],modeId:switchMode,tools:[],
        });
      }
    }
    const existing=owner.listSessions();
    const selectedSessions=shared
      ? (existing.length?[...existing]:[owner.createSession(agents[0]!.id,'Conversation 1')])
      : agents.map(agent=>{
          const matches=existing.filter(s=>s.profileId===agent.id);
          if(matches.length>1) throw new Error('TORI_FIXTURE_STATE_DENIED');
          return matches[0]??owner.createSession(agent.id,agent.title+' workspace');
        });
    const sessionById=new Map(selectedSessions.map(session=>[session.id,session]));
    const paths=branchPaths=inlineReview?openInlinePaths(options.directory):undefined;
    const versionBusy=new Set<string>();
    const versionSend=Symbol('internal version save');
    function registerRoot(session:typeof selectedSessions[number]){
      if(paths)paths.root(session.id,conversationIdForThreadId(session.threadId)!);
    }
    selectedSessions.forEach(registerRoot);
    const versions=paths?createMastraConversationBranchPort({store:dedicated.store,threadCoordinator,actorId:ownerId,
      authorizeConversation(id){const session=paths.sessionFor(id);return !!session&&sessionById.has(session);},
      async readTurn(turnId){try{return await service.getTurn(actor,turnId);}catch{return;}}
    }):undefined;
    const parentFor=(id:string)=>management?.read(id)?.status==='active'?agents[0]!.id:id;
    const availableProfile=(id:string)=>
      (agents.some(a=>a.id===id)||management?.read(id)?.status==='active')&&
      readMount()?.agentActivations.some(a=>a.id===parentFor(id))===true;
    function participantInstructions(profileId:string){
      if(!shared)throw new Error('TORI_PROFILE_UNAVAILABLE');
      if(management?.read(profileId))return management.instructions(profileId,()=>editable(profileId));
      if(!availableProfile(profileId))throw new Error('TORI_PROFILE_UNAVAILABLE');
      return owner.agentInstructions(profileId);
    }
    if(native.nativeDraft)writeDraft=async input=>{
      if(closed)throw new Error('TORI_NATIVE_DRAFT_UNAVAILABLE');
      const instructions=participantInstructions(input.agentId);
      const saved=await instructions.setInstructions(input.revision,input.instructions);
      const {revision,appliedInstructionsRevision}=saved;
      const draftApplied='draftApplied' in saved&&typeof saved.draftApplied==='boolean'?saved.draftApplied:undefined;
      return {revision,canApply:true,
        ...(appliedInstructionsRevision===undefined?{}:{appliedInstructionsRevision}),
        ...(draftApplied===undefined?{}:{draftApplied})};
    };
    const selectableAgents=()=>[...agents,...(management?.list().filter(entry=>entry.status==='active')??[])];
    const agentsView=()=>({profiles:[
      ...agents.map(agent=>({...agent,builtin:true,revision:0,status:'active' as const})),
      ...(management?.list()??[]),
    ]});
    async function settledTranscript(sessionId:string,pathId?:string):Promise<FixtureMessage[]> {
      const session=requireSession(sessionId);
      const conversationId=pathId??conversationIdForThreadId(session.threadId);
      if(!conversationId)throw new Error('TORI_FIXTURE_SCOPE_DENIED');
      if(versions)return (await versions.read(conversationId)).flatMap(row=>{
        const label=agents.find(agent=>agent.id===row.participantId)?.title ??
          management?.author(row.participantId,row.activationVersion,row.agentProfileVersion);
        return label?[{id:row.id,role:row.role,text:row.text,...(row.role==='assistant'?{author:label,replyToRun:row.turnId}:{})}]:[];
      });
      const archived=await exportPort.exportConversationThread(conversationId);
      if(!archived)return [];
      if(archived.actorId!==actor.actorId||archived.conversationId!==conversationId)throw new Error('TORI_FIXTURE_SCOPE_DENIED');
      const receipts = new Map<string, Awaited<ReturnType<typeof service.getTurn>>>();
      const messages:FixtureMessage[]=[];
      for(const row of archived.messages){
        if((row.role!=='user'&&row.role!=='assistant')||!row.text)continue;
        const pin=row.sharedConversation;
        if(!pin)continue;
        let receipt=receipts.get(pin.turnId);
        if(!receipt){
          try{receipt=await service.getTurn(actor,pin.turnId);}catch{continue;}
          receipts.set(pin.turnId,receipt);
        }
        const label=agents.find(agent=>agent.id===pin.participantId)?.title ??
          management?.author(pin.participantId,pin.activationVersion,pin.agentProfileVersion);
        if(!label||receipt.status!=='completed'||receipt.threadId!==session.threadId||
           receipt.agentProfileVersion!==pin.agentProfileVersion||
           receipt.admission?.activationVersion!==pin.activationVersion)continue;
        messages.push({id:session.id+':'+row.seq,role:row.role,text:row.text,
          ...(row.role==='assistant'?{author:label,replyToRun:pin.turnId}:{})});
      }
      return messages;
    }
    const resolveThinkingWorkspace:Parameters<typeof createPlanSummaryPort>[0]['resolveWorkspaceId']=(turn)=>{
      if(turn.actorId!==actor.actorId)return;
      try{
        const pathId=conversationIdForThreadId(turn.threadId);
        const id=pathId&&paths?paths.sessionFor(pathId):undefined;
        const session=paths?(id?sessionById.get(id):undefined):owner.resolveThread(turn.threadId);
        if(session&&sessionById.has(session.id)&&visibleSession(session.id)&&(!shared||!owner.readChatMetadata(session.id).archived))
          return session.workspaceId;
      }catch{/* No foreign thread details are surfaced. */}
    };
    const orderedTrace=(ownerLocal||glmReview)&&versions?createOrderedTurnTrace():undefined;
    const planSummary=(liveSelection||ownerConfig)&&summary?
      createPlanSummaryPort({...summary,resolveWorkspaceId:resolveThinkingWorkspace,observeReasoning:orderedTrace?.reason,...(ownerLocal||glmReview?{diagnosticKind:'summary' as const}:{})}):undefined;
    const nativeThinkingPort=ownerConfig&&nativeThinking?
      createPlanSummaryPort({...nativeThinking,resolveWorkspaceId:resolveThinkingWorkspace,observeReasoning:orderedTrace?.reason,...(ownerLocal||glmReview?{diagnosticKind:'reasoning' as const}:{})}):undefined;
    const portFor=(binding:{readonly providerId:string;readonly modelId:string;readonly allowedTools:readonly unknown[]})=>
      [planSummary,...(binding.allowedTools.length?[]:[nativeThinkingPort])].find(port=>
        port?.binding.route.provider===binding.providerId&&port.binding.route.model===binding.modelId);
    const resolveProviderCapabilities=createProviderCapabilityProjection(adapters,(providerId,modelId,format)=>{
      const port=format==='summary'?planSummary:nativeThinkingPort;
      const binding=port?.binding;
      return binding?.route.provider===providerId&&binding.route.model===modelId?binding.source:undefined;
    });
    const denyTool=async()=>{throw new Error('TORI_FIXTURE_TOOLS_DENIED');};
    const extensionChatTools=registeredChatTools(options.extensions).map(tool=>{
      const ref=generated?.chatRefs.find(candidate=>candidate.id===tool.actionId);
      if(!ref)throw Error('TORI_EXTENSION_CHAT_TOOL_INACTIVE');
      const definition=defineCapability({
        ...ref,effect:tool.write?'write':'read',description:tool.description,
        ...(tool.write?{output:tool.write.output,idempotency:'keyed' as const}:{}),
        input:tool.input??defineContract({
          id:ref.id+'-chat-input',revision:'1',expected:'Empty read request',
          descriptiveJsonSchema:{type:'object',properties:{},additionalProperties:false},
          parse(value){
            return value&&typeof value==='object'&&[null,Object.prototype].includes(Object.getPrototypeOf(value))&&Reflect.ownKeys(value).length===0
              ?{ok:true,value:{}}
              :{ok:false,issues:[{code:'invalid_type',path:'(root)',message:'Expected empty read request.'}]};
          },
        }),
        invoke:denyTool,
      });
      return Object.freeze({tool,definition,ref:{capabilityId:definition.id,capabilityRevision:definition.revision}});
    });
    const extensionChatSkills=cumulativeCatalog ? options.extensions?.chatSkills??[] : [];
    type ProposalLease=NonNullable<ReturnType<Stage04LiveQualification['prepare']>>;
    const proposalLease=new AsyncLocalStorage<ProposalLease>();
    const capabilityBridge:MastraTurnExecutorDeps['capabilityBridge']=toolQualification||extensionChatTools.length?{
      resolveCapability:(id,revision)=>toolQualification?fixtureTools.find(tool=>tool.id===id&&tool.revision===revision):
        extensionChatTools.find(item=>item.definition.id===id&&item.definition.revision===revision)?.definition,
      inputValidationFeedback:(id,revision)=>extensionChatTools.find(item=>
        item.definition.id===id&&item.definition.revision===revision)?.tool.inputValidationFeedback,
      async invoke(cap,arg,ctx){
        if(toolQualification&&fixtureTools.some(tool=>cap===tool))
          return cap.invoke(arg,ctx as Parameters<typeof fixtureTool.invoke>[1]);
        const selected=extensionChatTools.find(item=>item.definition===cap);
        const parsed=selected?.definition.input?.parse(arg);
        if(!selected||!native.extensionHost||!parsed?.ok) return denyTool();
        const trusted=ctx as typeof ctx & ChatWriteInvocationContext & {victTurnId?:string;victActorId?:string};
        if(trusted.victActorId!==actor.actorId||!trusted.victTurnId||trusted.signal?.aborted||!await native.stillAuthorized())
          return denyTool();
        const turn=await service.getTurn(actor,trusted.victTurnId);
        const binding=turn.admission;
        const isAdmittedState=(status:typeof turn.status)=>status==='running'||(!!selected.tool.write&&status==='awaiting-approval');
        if(!isAdmittedState(turn.status)||!binding||binding.applicationReleaseVersion!==native.selection.releaseVersion||
          binding.releaseSelectionRevision!==native.selectionRevision||
          !binding.allowedTools.some(ref=>ref.capabilityId===selected.ref.capabilityId&&ref.capabilityRevision===selected.ref.capabilityRevision))return denyTool();
        const session=authorizedSession(actor,turn.threadId);
        const configured=await ownerRoute(Number(binding.settingsRevision),binding.selectionId);
        if(!configured||!session||configured.route.providerId!==binding.providerId||
          configured.route.modelId!==binding.modelId||configured.route.providerConnectionId!==binding.providerConnectionId)return denyTool();
        async function pin(){
          const accessRevision=owner.chatAccess?.revision();
          const currentChoice=await readSelection(actor,session!,binding!.selectionId);
          if(!currentChoice||currentChoice.policyRevision!==binding!.policyRevision||currentChoice.settingsRevision!==binding!.settingsRevision)return;
          const eligible=await eligibleChatTools(session!,configured!.route);
          const stamp=policyWithChat(currentChoice.basePolicyRevision??currentChoice.policyRevision,eligible);
          if(stamp!==binding!.policyRevision||accessRevision!==owner.chatAccess?.revision())return;
          return eligible.find(item=>item.tool===selected.tool);
        }
        // A UI offer may become unavailable mid-turn. It yields inert model
        // text, never an interactive card or an effect, after revocation.
        const unavailable=()=>selected.tool.acceptResult?{offered:false}:denyTool();
        const accessFence=owner.chatAccess?.revision();
        const admitted=await pin();
        if(!admitted||trusted.signal?.aborted)return unavailable();
        let active=true;
        let write:ChatWriteAuthority|undefined;
        let closeQualification:(()=>void)|undefined;
        if(selected.tool.write){
          const workflow=native.writeWorkflows.get(selected.tool.actionId);
          if(!workflow?.active()||!admitted.epoch)return denyTool();
          const qualification=proposalLease.getStore();
          if(qualification&&!trusted.signal)return denyTool();
          const decision=qualification?undefined:await readChatWriteDecision(stores,turn,trusted,selected.ref,parsed.value);
          const invocation=qualification?await readClaimedChatWrite(stores,turn,trusted,selected.ref,parsed.value):decision?.invocation;
          if(!invocation)return denyTool();
          const claimed=qualification?.claim({scope:qualification.scope,record:invocation,input:parsed.value,signal:trusted.signal!});
          closeQualification=claimed?.close;
          write=Object.freeze({
            invocationId:invocation.invocationId,idempotencyKey:invocation.idempotencyKey,workflowActivationVersion:workflow.version,
            ...(decision?{approvalId:decision.approvalId}:{}),
            ...(claimed&&qualification?{
              permitEvidence:claimed.permitEvidence,
              bindQualificationBroker:(nativeRunId:string)=>claimed.bindBrokerRun(qualification.scope,nativeRunId),
            }:{}),
            stillAssigned:()=>!closed&&owner.chatAccess?.revision()===accessFence&&
              assigned('tool',session.profileId,selected.tool.actionId),
            async authorizes(){
              const accessRevision=owner.chatAccess?.revision();
              if(!active||trusted.signal?.aborted||!workflow.active()||!await native.stillAuthorized())return false;
              const current=await service.getTurn(actor,turn.turnId);
              const choice=await pin();
              const scope=authorizedSession(actor,turn.threadId);
              if(!isAdmittedState(current.status)||scope?.id!==session!.id||scope.workspaceId!==session!.workspaceId||
                choice?.epoch!==admitted!.epoch)return false;
              const valid=decision
                ?(await readChatWriteDecision(stores,current,trusted,selected!.ref,parsed!.value,invocation))?.approvalId===decision.approvalId
                :!!claimed&&!!await readClaimedChatWrite(stores,current,trusted,selected!.ref,parsed!.value,invocation);
              return valid&&active&&!trusted.signal?.aborted&&workflow.active()&&
                accessRevision===owner.chatAccess?.revision()&&selected!.tool.admissionEpoch?.()===admitted!.epoch;
            },
          });
        }
        const subject=Object.freeze({
          actorId:actor.actorId,workspaceId:session.workspaceId,profileId:session.profileId,
          releaseVersion:native.selection.releaseVersion,selectionRevision:native.selectionRevision,
          sessionId:session.id,threadId:turn.threadId,turnId:turn.turnId,
          ...(admitted.epoch===undefined?{}:{epoch:admitted.epoch}),...(trusted.signal?{signal:trusted.signal}:{}),
          ...(write?{write}:{}),
        });
        let result:NativeActionResult;
        try{
          if(write&&!await write.authorizes())return unavailable();
          const invoke=()=>track(Promise.resolve(selected.tool.invoke(subject,parsed.value)));
          result=await (write?native.withinChatWrite({
            actionId:selected.tool.actionId,actorId:actor.actorId,input:structuredClone(parsed.value),authority:write,
          },invoke):invoke());
        }catch{return unavailable();}
        finally{active=false;closeQualification?.();}
        if(trusted.signal?.aborted||!await native.stillAuthorized()||!(await pin()))return unavailable();
        if(!result.ok||result.receipt?.actionId!==selected.tool.actionId||result.receipt.releaseVersion!==native.selection.releaseVersion||
           result.receipt.generation!==native.selection.generation||result.receipt.runStatus!=='completed'||
           (write&&result.receipt.activationVersion!==write.workflowActivationVersion))return unavailable();
        if(!selected.tool.acceptResult)return result.value;
        try{return await selected.tool.acceptResult(subject,result);}
        catch{return unavailable();}
      },
      recordInvocationIntent:args=>service.recordToolInvocationIntent(args),
      claimInvocationRun:args=>stores.invocations.claimInvocationRun(args),
      settleInvocationRun:args=>stores.invocations.settleInvocationRun(args),
      settleInvocationPending:args=>stores.invocations.settleInvocationPending(args),
      reconcileAbandonedRun:args=>stores.invocations.reconcileAbandonedRun(args),
      requestApproval:args=>service.requestApproval(args),
      async findExistingApproval(invocationId){
        const approvals=await stores.approvals.listApprovalsForInvocation(invocationId);
        if(approvals.length>1)throw Error('TORI_EXTENSION_CHAT_APPROVAL_AMBIGUOUS');
        return approvals[0]?.approvalId;
      },
      async pollApprovalDecision(approvalId){
        // A suspended tool must not keep a deselected/closing host alive until
        // approval expiry. VICT settles the unexecuted attempt fail closed.
        if(!await native.stillAuthorized())return;
        const approval=await stores.approvals.getApproval(approvalId);
        return approval&&await stillPendingWrite(approval)?approval:undefined;
      },
      async consumeApproval(args){
        const consumed=await service.consumeApproval(args);
        if(consumed.approved){
          // The inherited bridge resumes the tool after consumption but does
          // not restore the durable turn phase for later tools/public context.
          const turn=await stores.turns.getTurn(args.turnId);
          if(turn?.status==='awaiting-approval'&&!await stores.turns.hasCancelIntent(args.turnId))
            await stores.turns.resumeTurn(args.turnId,Date.now());
        }
        return consumed;
      },
      updateInvocationStatus:args=>stores.invocations.updateInvocationStatus(args),
    }:{
      resolveCapability:()=>undefined,invoke:denyTool,recordInvocationIntent:denyTool,
      claimInvocationRun:denyTool,settleInvocationRun:denyTool,settleInvocationPending:denyTool,
      reconcileAbandonedRun:denyTool,requestApproval:denyTool,consumeApproval:denyTool,updateInvocationStatus:denyTool,
    };
    const hub=new AgentStreamHub({ledger:stores.streamLedger});
    if(orderedTrace){
      const publish=hub.publish.bind(hub);
      hub.publish=async raw=>{
        const settle=orderedTrace.reserve(raw);
        try{const accepted=await publish(raw);settle?.(true);return accepted;}
        catch(error){settle?.(false);throw error;}
      };
    }
    function observeExecution(prepared:PreparedMastraTurnExecutor,temporary=false,recordAttribution?:()=>void){
      const executor=prepared.executor;
      return {...executor,executeTurn(...args:Parameters<typeof executor.executeTurn>){
        recordAttribution?.();
        orderedTrace?.begin(args[0]);
        const operation=track(executor.executeTurn(...args));
        if(temporary)track(operation.finally(()=>prepared.productAgent.flush()));
        return operation;
      }};
    }
    const preparedAgents=(liveSelection||ownerConfig?[]:native.activations).map(activation=>{
      const agent=agents.find(a=>a.id===activation.profile.profile.id)!;
      const response=Object.freeze({kind:'text' as const,
        text:agent.title+' received your message. This reply was generated by the offline qualification fixture.'});
      // Every valid prompt receives the same disclosed response; no user data is echoed or sent.
      const script=new Proxy(Object.create(null),{get:()=>response});
      const model=createDeterministicOfflineModel({script});
      const beforeStream=options.beforeStream;
      const selectedModel=beforeStream===undefined?model:{
        ...model,
        async doStream(request:Parameters<typeof model.doStream>[0]&{abortSignal?:AbortSignal}){
          await beforeStream(agent.id,request.abortSignal);
          request.abortSignal?.throwIfAborted();
          return model.doStream(request);
        },
      };
      const modelFactory=(pin:ModelPin)=>{
        if(pin.provider!==route.provider||pin.routerModel!==route.provider+'/'+route.modelId||
          pin.providerCredentialVar!==undefined) throw new Error('TORI_QUALIFICATION_MODEL_PIN_MISMATCH');
        if(!plan) return selectedModel;
        const supplied=route.createModel!(pin);
        if(!supplied || typeof supplied!=='object' || !('provider' in supplied) || supplied.provider!==route.provider ||
          !('modelId' in supplied) || supplied.modelId!==route.modelId) throw new Error('TORI_PLAN_MODEL_PIN_MISMATCH');
        return supplied;
      };
      return prepareMastraTurnExecutor({stores,activation,hub,capabilityBridge,allowedTools:[],
        agentConfig:{store:dedicated.store,threadCoordinator,tracing:{sampling:{type:"never"}},modelFactory},
      });
    });
    const executors=preparedAgents.map(item=>observeExecution(item));
    function readMount(){
      const current=native.host.current();
      const assembly=current?.assembly;
      if(!assembly||(assembly.schema!=='vict.native-agent-application-assembly@1'&&
        assembly.schema!=='vict.native-composed-application-assembly@1')||
        current?.generation!==native.selection.generation) return;
      return {applicationId:appId,applicationReleaseVersion:native.selection.releaseVersion,
        releaseSelectionRevision:native.selectionRevision,agentActivations:assembly.agentActivations};
    }
    const onceId=(connectionId:string,modelId:string)=>'once.'+
      createHash('sha256').update(JSON.stringify([connectionId,modelId])).digest('hex');
    type SettingsView=Awaited<ReturnType<typeof owner.settings.view>>;
    function eligibleOneMessageModels(state:SettingsView){
      return state.connections.filter(connection=>connection.enabled).flatMap(connection=>
        connection.modelIds.filter(modelId=>{
          const adapter=adapters.get(connection.routeId);
          return adapter && (adapter.normalizeEndpoint ? !!connection.endpoint : adapter.models.some(model=>model.id===modelId));
        }).map(modelId=>({id:onceId(connection.id,modelId),title:`${modelId} · ${connection.label}`,
          connectionId:connection.id,modelId})));
    }
    async function resolveOfflineSettings(revision:number,selectionId?:string){
      try {
        if(!selectionId?.startsWith('once.'))return await owner.settings.resolveAppliedSelection(revision);
        if(!ownerConfig)return;
        const state=await owner.settings.view();
        if(state.revision!==revision)return;
        const chosen=eligibleOneMessageModels(state).find(option=>option.id===selectionId);
        if(!chosen)return;
        return await owner.settings.resolveAppliedSelection(revision,{
          connectionId:chosen.connectionId,modelId:chosen.modelId,
          modeId:state.defaultSelection?.modeId ?? modeId,tools:state.defaultSelection?.tools ?? [],
        });
      }
      catch { return undefined; }
    }
    function modeTools(mode:string,profileId:string){
      if(mode===modeId)return [];
      if(toolQualification&&mode===toolMode&&profileId==='tori')return toolGrant;
    }
    const capabilitiesFor=(route:ExtensionRoute)=>resolveProviderCapabilities(
      route.routeId,route.modelId,'enabled',route.endpoint);
    function modelAllows(registration:ProviderRequirements,route:ExtensionRoute){
      const {modelRouteSupported,requiredProviderCapabilities}=registration;
      if(modelRouteSupported&&!registration.modelRouteSupported?.(route))return false;
      return requiredProviderCapabilities
        ?mastraProviderMeetsRequirements(capabilitiesFor(route),requiredProviderCapabilities)
        :!!modelRouteSupported;
    }
    async function eligibleChatTools(session:Readonly<{workspaceId:string;profileId:string;activationRootId?:string}>,route:ExtensionRoute){
      if(options.extensions?.extensionAgentTurns?.active()||!extensionChatTools.length||session.profileId!=='tori'||session.activationRootId||
         !await native.stillAuthorized())return [];
      const eligible=await Promise.all(extensionChatTools.map(async item=>{
        try{
          const epoch=item.tool.admissionEpoch?.();
          if(item.tool.admissionEpoch&&epoch===undefined)return;
          if(!assigned('tool',session.profileId,item.tool.actionId)||!modelAllows(item.tool,route)||!await item.tool.eligible({
            actorId:actor.actorId,workspaceId:session.workspaceId,profileId:session.profileId,
            releaseVersion:native.selection.releaseVersion,selectionRevision:native.selectionRevision,
          })||!assigned('tool',session.profileId,item.tool.actionId)||item.tool.admissionEpoch?.()!==epoch)return;
          return {...item,epoch};
        }catch{return;}
      }));
      return await native.stillAuthorized()?eligible.filter((item):item is NonNullable<typeof item>=>!!item):[];
    }
    function assigned(kind:ChatAccessKind,agentId:string,id:string){
      // Preserve the qualified built-in responder. Other responder/tool
      // combinations require their own installed activation qualification.
      return agentId==='tori'&&(owner.chatAccess?.permits(kind,agentId,id,true)??true);
    }
    async function eligibleChatSkills(
      session:Readonly<{workspaceId:string;profileId:string;activationRootId?:string}>, route:ExtensionRoute,
    ){
      if(options.extensions?.extensionAgentTurns?.active()||session.activationRootId||!await native.stillAuthorized())return [];
      const subject={actorId:actor.actorId,workspaceId:session.workspaceId,profileId:session.profileId,
        releaseVersion:native.selection.releaseVersion,selectionRevision:native.selectionRevision};
      const checked=await Promise.all(extensionChatSkills.map(async source=>{
        try {
          const epoch=source.admissionEpoch();
          if(!epoch||!assigned('skill',session.profileId,source.id)||!modelAllows(source,route)||
            !await source.eligible(subject)||!assigned('skill',session.profileId,source.id)||source.admissionEpoch()!==epoch)return;
          return {source,epoch};
        }catch{return;}
      }));
      return await native.stillAuthorized()?checked.filter(item=>item!==undefined):[];
    }
    function policyWithChat(base:string,eligible:Awaited<ReturnType<typeof eligibleChatTools>>){
      const dynamic=eligible.filter(item=>item.tool.admissionEpoch).map(item=>[item.ref.capabilityId,item.epoch]);
      return dynamic.length?base+'.'+createHash('sha256').update(JSON.stringify(dynamic)).digest('hex'):base;
    }
    async function ownerRoute(revision:number,selectionId?:string){
      const effective=await resolveOfflineSettings(revision,selectionId);
      if(!effective) return;
      const adapter=adapters.get(effective.routeId);
      if(ownerConfig?(!adapter||(adapter.normalizeEndpoint?!effective.endpoint:!adapter.models.some(model=>model.id===effective.selection.modelId))):effective.routeId!==switchRouteId) return;
      const route={routeId:effective.routeId,connectionRevision:effective.connectionRevision,credentialRef:effective.credentialRef,
        providerConnectionId:effective.selection.connectionId,providerId:adapter?.providerId??OFFLINE_MODEL_PROVIDER,
        modelId:effective.selection.modelId,endpoint:effective.endpoint};
      return {effective,route,adapter};
    }
    function readPlanChoice(revision:number){
      try{return liveSelection?.resolve(planScope,revision);}
      catch{return undefined;}
    }
    async function derive(input:Parameters<NonNullable<ToriAdmissionInputs['resolveVariant']>>[0]){
      if(liveSelection){
        const choice=readPlanChoice(Number(input.choice.settingsRevision));
        const parent=native.activations.find(entry=>entry.activationVersion===input.parent.activationVersion&&
          entry.agentProfileVersion===input.parent.profileVersion);
        if(!choice||!parent)return;
        const instructionRevision=input.choice.appliedInstructionsRevision;
        let appliedInstructions:Awaited<ReturnType<typeof owner.settings.readAppliedInstructions>>|undefined;
        if(instructionRevision!==undefined){
          try{appliedInstructions=await owner.settings.readAppliedInstructions(instructionRevision);}
          catch{return;}
        }
        return prepareExecutionVariant({...input,parent,route:choice.route,
          policy:{revision:choice.policyRevision,settingsRevision:String(choice.settingsRevision),activeRoute:choice.route,
            behaviorModes:[choice.behaviorMode],permittedTools:[]},
          appliedInstructions,createRegistry:()=>createFixtureRegistry(planInstructions),
        })?.activation;
      }
      const configured=await ownerRoute(Number(input.choice.settingsRevision),input.choice.selectionId);
      if(!configured) return;
      const {effective,route:appliedRoute}=configured;
      const activation=native.activations.find(entry=>
        entry.activationVersion===input.parent.activationVersion &&
        entry.agentProfileVersion===input.parent.profileVersion);
      if(!activation) return;
      const custom=management?.read(input.session.profileId);
      if(custom?.status==='archived')return;
      const baseTools=modeTools(effective.selection.modeId,input.session.profileId);
      if(!baseTools)return;
      const permittedTools=[...baseTools,...(await eligibleChatTools(input.session,appliedRoute)).map(item=>item.ref)];
      return prepareExecutionVariant({
        ...input,parent:activation,route:appliedRoute,
        ...(custom?{customChatProfile:{id:custom.id,revision:custom.revision}}:{}),
        policy:{revision:shared?input.choice.policyRevision:'1',settingsRevision:String(effective.settingsRevision),activeRoute:appliedRoute,
          behaviorModes:[effective.selection.modeId],permittedTools},
                appliedInstructions:shared
          ? (input.choice.appliedInstructionsRevision===undefined?undefined:
              await participantInstructions(input.session.profileId).readAppliedInstructions(input.choice.appliedInstructionsRevision))
          : effective.appliedInstructions,
        createRegistry:()=>createFixtureRegistry(activeInstructions,toolQualification,shared,generated?.chatRefs),
      })?.activation;
    }
    async function readSelection(requester:Parameters<ToriAdmissionInputs['readSelection']>[0],
      session:Parameters<ToriAdmissionInputs['readSelection']>[1],selectionId?:string){
      if(requester.actorId!==actor.actorId||(options.extensions&&!await native.stillAuthorized())) return;
      const activation=readMount()?.agentActivations.find(a=>a.id===(session.activationRootId??session.profileId));
      if(!activation) return;
      if(liveSelection){
        let r:number;
        try{r=liveSelection.view(planScope).settingsRevision;}catch{return;}
        const choice=readPlanChoice(r);
        if(!choice||choice.profileId!==session.profileId)return;
        const {appliedInstructionsRevision}=await owner.settings.view();
        return {selectionId:choice.selectionId,settingsRevision:String(choice.settingsRevision),
          policyRevision:choice.policyRevision,profileId:session.profileId,targetActivationVersion:activation.activationVersion,
          ...(appliedInstructionsRevision===undefined?{}:{appliedInstructionsRevision}),
          executionVariant:true as const,providerConnectionId:choice.route.providerConnectionId,
          providerId:choice.route.providerId,modelId:choice.route.modelId,behaviorMode:choice.behaviorMode,
          requestedTools:[],permittedTools:[]};
      }
      if(switchProof){
        const configured=await ownerRoute((await owner.settings.view()).revision,selectionId);
        if(!configured) return;
        const {effective,route:appliedRoute}=configured;
        const baseTools=modeTools(effective.selection.modeId,session.profileId);
        if(!baseTools)return;
        const accessRevision=owner.chatAccess?.revision();
        const eligible=await eligibleChatTools(session,appliedRoute);
        if(accessRevision!==owner.chatAccess?.revision())return;
        const refs=eligible.map(item=>item.ref);
        const permittedTools=[...baseTools,...refs];
        const requestedTools=[...effective.selection.tools,...refs];
        const profileSettings=shared?await participantInstructions(session.profileId).view():undefined;
        if(accessRevision!==owner.chatAccess?.revision())return;
        const basePolicyRevision=shared?'1.'+session.responderRevision+'.'+profileSettings!.revision+
          (accessRevision===undefined?'':'.'+accessRevision):'1';
        return {selectionId:selectionId?.startsWith('once.')?selectionId:'switch.'+session.id,settingsRevision:String(effective.settingsRevision),
          policyRevision:policyWithChat(basePolicyRevision,eligible),basePolicyRevision,
          ...(profileSettings?.appliedInstructionsRevision===undefined?{}:{appliedInstructionsRevision:profileSettings.appliedInstructionsRevision}),
          profileId:session.profileId,targetActivationVersion:activation.activationVersion,executionVariant:true as const,
          providerConnectionId:appliedRoute.providerConnectionId,providerId:appliedRoute.providerId,
          modelId:appliedRoute.modelId,behaviorMode:effective.selection.modeId,requestedTools,permittedTools};
      }
      return {selectionId:(plan?'qualification.':'fixture.')+session.profileId,settingsRevision:'1',policyRevision:'1',profileId:session.profileId,
        targetActivationVersion:activation.activationVersion,providerConnectionId:route.connectionId,
        providerId:route.provider,modelId:route.modelId,behaviorMode:plan?'qualification-no-tools':'fixture-no-tools',
        requestedTools:[],
        permittedTools:[]};
    }
    function authorizedSession(requester:typeof actor,threadId:string){
        if(requester.actorId!==actor.actorId) return;
        try {
          const pathId=conversationIdForThreadId(threadId);
          const ownerSession=pathId&&paths?paths.sessionFor(pathId):undefined;
          const session=paths?(ownerSession?sessionById.get(ownerSession):undefined):owner.resolveThread(threadId);
          if(!session||!sessionById.has(session.id))return;
          if(!shared)return session;
          const responder=owner.readResponder(session.id);
          if(!availableProfile(responder.profileId))return;
          const activationRootId=parentFor(responder.profileId);
          return {...session,threadId,profileId:responder.profileId,responderRevision:responder.revision,
            ...(activationRootId===responder.profileId?{}:{activationRootId})};
        } catch { return; }
    }
    const service=new AgentTurnService({stores,resolveAdmission:createToriAdmissionResolver({
      readMount,
      authorizeSession:authorizedSession,
      readSelection,
      resolveVariant:switchProof||liveSelection?derive:undefined,
      async prepareExecutor(binding,session){
        if(liveSelection){
          const mount=readMount();
          const choice=await readSelection(actor,session);
          const parent=mount?.agentActivations.find(entry=>entry.id===(session.activationRootId??session.profileId));
          const snapshot=readPlanChoice(Number(binding.settingsRevision));
          if(!mount||!choice||!parent||!snapshot||choice.settingsRevision!==binding.settingsRevision||
            snapshot.route.providerConnectionId!==binding.providerConnectionId||
            snapshot.route.providerId!==binding.providerId||snapshot.route.modelId!==binding.modelId||binding.allowedTools.length)return;
          const activation=await derive({session,mount,parent,choice});
          if(!activation||activation.activationVersion!==binding.activationVersion||
            activation.agentProfileVersion!==binding.agentProfileVersion)return;
          return observeExecution(prepareMastraTurnExecutor({stores,activation,hub,capabilityBridge,allowedTools:[],
            ...(planSummary&&planSummary.binding.route.provider===binding.providerId&&
              planSummary.binding.route.model===binding.modelId?{providerSummary:planSummary.binding}:{}),
            agentConfig:{store:dedicated.store,threadCoordinator,tracing:{sampling:{type:'never'}},
              modelFactory:pin=>liveSelection.prepareModel(snapshot,pin)},
          }),true);
        }
        if(switchProof){
          const mount=readMount();
          const choice=await readSelection(actor,session,binding.selectionId);
          const parent=mount?.agentActivations.find(entry=>entry.id===(session.activationRootId??session.profileId));
          if(!mount || !parent || !choice || choice.settingsRevision!==binding.settingsRevision || choice.policyRevision!==binding.policyRevision) return;
          const derived=await derive({session,mount,parent,choice});
          if(!derived || derived.activationVersion!==binding.activationVersion ||
            derived.agentProfileVersion!==binding.agentProfileVersion || (!toolQualification&&!extensionChatTools.length&&binding.allowedTools.length)) return;
          if(ownerConfig){
            const configured=await ownerRoute(Number(binding.settingsRevision),binding.selectionId);
            const adapter=configured?.adapter;
            if(!configured||!adapter||configured.route.providerId!==binding.providerId||
              configured.route.providerConnectionId!==binding.providerConnectionId||configured.route.modelId!==binding.modelId) return;
            let qualification:ProposalLease|undefined;
            if(stage04Qualification){
              const exact=extensionChatTools.find(item=>item.ref.capabilityId===stage04ProposalBinding.action&&
                item.ref.capabilityRevision===stage04ProposalBinding.revision&&item.tool.input?.id===stage04ProposalBinding.input&&
                item.tool.input.revision===stage04ProposalBinding.revision&&item.tool.write?.capabilityId===stage04ProposalBinding.effect&&
                item.tool.write.capabilityRevision===stage04ProposalBinding.revision);
              const workflow=exact&&native.writeWorkflows.get(exact.tool.actionId);
              const epoch=exact?.tool.admissionEpoch?.();
              if(!exact||!workflow?.active()||!epoch||!options.extensions||!shared||choice.appliedInstructionsRevision!==undefined||
                configured.effective.endpoint!==undefined||binding.allowedTools.length!==1||
                binding.allowedTools[0]?.capabilityId!==exact.ref.capabilityId||
                binding.allowedTools[0].capabilityRevision!==exact.ref.capabilityRevision)return;
              qualification=stage04Qualification.prepare({
                actorId:actor.actorId,workspaceId:session.workspaceId,sessionId:session.id,threadId:session.threadId,
                routeId:configured.route.routeId,providerId:binding.providerId,providerConnectionId:binding.providerConnectionId,
                modelId:binding.modelId,settingsRevision:binding.settingsRevision,policyRevision:binding.policyRevision,
                agentActivation:binding.activationVersion,releaseVersion:native.selection.releaseVersion,
                selectionRevision:native.selectionRevision,extensionEpoch:epoch,workflowActivation:workflow.version,
                capabilityId:exact.ref.capabilityId,capabilityRevision:exact.ref.capabilityRevision,
                packageDigest:options.extensions.contributionSetDigest,
              },binding.allowedTools,()=>!closed&&workflow.active()&&exact.tool.admissionEpoch?.()===epoch);
              if(!qualification)return;
            }
            let credential:string|undefined;
            try{credential=await product.credentials.get(configured.route.credentialRef);}
            catch{return;}
            if(credential===undefined) return;
            const modelPin=derived.profile.profile.modelProfile;
            if(modelPin.provider!==binding.providerId||modelPin.routerModel!==binding.providerId+'/'+binding.modelId||
              modelPin.providerCredentialVar!==undefined)return;
            const connectionCurrent=async()=>{
              const latest=await ownerRoute(Number(binding.settingsRevision),binding.selectionId);
              return !!latest&&latest.effective.endpoint===configured.effective.endpoint&&
                latest.route.credentialRef===configured.route.credentialRef&&latest.route.routeId===configured.route.routeId&&
                latest.route.connectionRevision===configured.route.connectionRevision&&
                latest.route.modelId===configured.route.modelId&&latest.route.providerId===configured.route.providerId&&
                latest.route.providerConnectionId===configured.route.providerConnectionId;
            };
            const authorizesPlanRequest=async()=>{
              if(closed||!await native.stillAuthorized())return false;
              const active=authorizedSession(actor,session.threadId);
              return active?.id===session.id&&active.workspaceId===session.workspaceId&&
                active.profileId===session.profileId&&await connectionCurrent()&&!closed;
            };
            let model:unknown;
            try{model=await adapter.prepare(binding.modelId,credential,modelPin,configured.effective.endpoint,
              adapter.authorization==='sign-in'?authorizesPlanRequest:undefined);}
            catch{return; /* Do not expose a provider credential or upstream error. */}
            if(!model||typeof model!=='object'||!('provider' in model)||model.provider!==binding.providerId||
              !('modelId' in model)||model.modelId!==binding.modelId||!await connectionCurrent())return;
            const custom=management?.read(session.profileId);
            if(session.activationRootId&&(custom?.status!=='active'||!profileUses.has(session.profileId)))return;
            const skills=extensionChatSkills.length?await eligibleChatSkills(session,configured.route):[];
            if(extensionChatSkills.length){
              const choiceAfterSkills=await readSelection(actor,session,binding.selectionId);
              if(choiceAfterSkills?.policyRevision!==binding.policyRevision||
                choiceAfterSkills.settingsRevision!==binding.settingsRevision)return;
            }
            const displayPort=portFor(binding);
            const display=capabilitiesFor(configured.route).thinkingDisplay;
            // Mastra skill discovery contributes SDK functions independently of effect tools.
            const sdkToolsPresent=skills.length>0||binding.allowedTools.length>0;
            const displayPortBacksDescriptor=display?.format==='summary'?displayPort===planSummary:displayPort===nativeThinkingPort;
            const displayBinding=display&&displayPortBacksDescriptor&&
              !(display.availability==='tool-free'&&sdkToolsPresent)?displayPort?.binding:undefined;
            const bridge:typeof capabilityBridge=qualification?{
              ...capabilityBridge,quietWriteApprovals:qualification.quietWriteApprovals,
              invoke:(...args)=>proposalLease.run(qualification!,()=>capabilityBridge.invoke(...args)),
            }:capabilityBridge;
            const governedSkills:GovernedSkillPolicy|undefined=skills.length ? {
              workspaceId:session.workspaceId,
              async admit(scope){
                if(scope.actorId!==actor.actorId||scope.workspaceId!==session.workspaceId||
                  scope.threadId!==session.threadId||scope.activationVersion!==derived.activationVersion||
                  scope.agentProfileVersion!==derived.agentProfileVersion)return;
                const grant={
                  scope,skills:skills.map(item=>item.source.skill),
                  async stillCurrent(){
                    const accessRevision=owner.chatAccess?.revision();
                    if(closed||!await native.stillAuthorized())return false;
                    const active=authorizedSession(actor,scope.threadId);
                    if(active?.id!==session.id||active.workspaceId!==scope.workspaceId||active.profileId!==session.profileId)return false;
                    const turn=await service.getTurn(actor,scope.turnId);
                    if(turn.threadId!==scope.threadId||turn.status!=='running'||
                      turn.admission?.activationVersion!==scope.activationVersion||
                      turn.admission.agentProfileVersion!==scope.agentProfileVersion)return false;
                    const choice=await readSelection(actor,active,binding.selectionId);
                    if(choice?.policyRevision!==binding.policyRevision||choice.settingsRevision!==binding.settingsRevision)return false;
                    const eligible=await eligibleChatSkills(active,configured.route);
                    const current=authorizedSession(actor,scope.threadId);
                    return !closed&&accessRevision===owner.chatAccess?.revision()&&
                      current?.id===active.id&&current.workspaceId===scope.workspaceId&&
                      current.profileId===active.profileId&&skills.every(pinned=>
                        assigned('skill',active.profileId,pinned.source.id)&&pinned.source.admissionEpoch()===pinned.epoch&&
                        eligible.some(item=>item.source===pinned.source&&item.epoch===pinned.epoch));
                  },
                };
                return await grant.stillCurrent()?grant:undefined;
              },
            } : undefined;
            const observed=observeExecution(prepareMastraTurnExecutor({stores,activation:derived,hub,capabilityBridge:bridge,allowedTools:binding.allowedTools,
              ...(displayBinding?{providerSummary:displayBinding}:{}),
              agentConfig:{store:dedicated.store,threadCoordinator,tracing:{sampling:{type:'never'}},
                ...(governedSkills?{governedSkills}:{}),
                ...(shared?{sharedConversation:{
                  participantId:session.profileId,
                  async readPublicMessages(request){
                    if(request.actorId!==actor.actorId||request.threadId!==session.threadId)
                      throw new Error('TORI_FIXTURE_SCOPE_DENIED');
                    const turn=await service.getTurn(actor,request.turnId);
                    if(turn.threadId!==session.threadId||turn.admission?.activationVersion!==derived.activationVersion||
                       turn.status!=='running')throw new Error('TORI_FIXTURE_SCOPE_DENIED');
                    return (await settledTranscript(session.id)).map(({role,text})=>({role,content:text}));
                  },
                }}:{}),
                modelFactory(pin){
                  if(pin.id!==modelPin.id||pin.revision!==modelPin.revision||pin.provider!==modelPin.provider||
                    pin.routerModel!==modelPin.routerModel||pin.providerCredentialVar!==undefined)
                    throw new Error('TORI_PROVIDER_MODEL_PIN_MISMATCH');
                  return model;
                },
              },
            }),true,custom?()=>management!.rememberAuthor(
              custom.id,derived.activationVersion,derived.agentProfileVersion,custom.title):undefined);
            if(!qualification)return observed;
            return {...observed,async executeTurn(command,handle){
              // No owner history, customized instructions, arbitrary prompt
              // or second provider turn enters this isolated qualification.
              const choice=await readSelection(actor,session,binding.selectionId);
              if(choice?.policyRevision!==binding.policyRevision||choice.settingsRevision!==binding.settingsRevision||
                (await settledTranscript(session.id)).length||await stores.turns.hasCancelIntent(command.turnId)||
                !await native.stillAuthorized()||!qualification!.beginTurn(command,handle.abortSignal))
                return {status:'failed' as const,errorCode:'TORI_STAGE04_QUALIFICATION_DENIED'};
              try{return await observed.executeTurn(command,handle);}
              finally{stage04Qualification!.revoke();}
            }};
          }
          if(!switchModels.some(id=>id===binding.modelId)) return;
          const response={kind:'text' as const,text:'Synthetic reply from '+binding.modelId};
          const offline=createDeterministicOfflineModel({script:new Proxy(Object.create(null),{get:()=>response})});
          return observeExecution(prepareMastraTurnExecutor({stores,activation:derived,hub,capabilityBridge,allowedTools:[],
            agentConfig:{store:dedicated.store,threadCoordinator,tracing:{sampling:{type:'never'}},
              modelFactory(pin){
                if(pin.provider!==OFFLINE_MODEL_PROVIDER || pin.routerModel!==OFFLINE_MODEL_PROVIDER+'/'+binding.modelId ||
                  pin.providerCredentialVar!==undefined) throw new Error('TORI_SWITCH_MODEL_PIN_MISMATCH');
                return {...offline,modelId:binding.modelId,async doStream(request:Parameters<typeof offline.doStream>[0]){
                  switchProof.observeDispatch?.(binding.modelId);
                  return offline.doStream(request);
                }};
              }},
          }),true);
        }
        if(binding.providerId!==route.provider || binding.modelId!==route.modelId ||
           binding.providerConnectionId!==route.connectionId ||
           binding.allowedTools.length) return;
        return executors.find(e=>e.activationVersion===binding.activationVersion);
      },
    }),ids:{turnId:randomUUID,streamId:randomUUID,invocationId:randomUUID,approvalId:randomUUID,
      idempotencyKey:randomUUID,cancelId:randomUUID}});
    await service.reconcileAfterRestart();
    const inFlight=new Set<Promise<unknown>>();
    let closing:Promise<void>|undefined;
    function requireSession(id:string){
      const session=sessionById.get(id);
      if(closed || !session || (shared&&owner.readChatMetadata(id).archived)) throw new Error('TORI_FIXTURE_SCOPE_DENIED');
        const active=paths?.active(id);
      return active?{...session,threadId:mastraThreadIdForConversation(active)}:session;
    }
    async function stillPendingWrite(approval:AgentApprovalRecord){
      if(approval.effect!=='write'||approval.actorId!==actor.actorId||
        !native.writeWorkflows.get(approval.capabilityId)?.active()||!await native.stillAuthorized())return false;
      const turn=await stores.turns.getTurn(approval.turnId);
      const bound=turn?.admission;
      if(turn?.status!=='awaiting-approval'||!bound||bound.applicationReleaseVersion!==native.selection.releaseVersion||
        bound.releaseSelectionRevision!==native.selectionRevision||await stores.turns.hasCancelIntent(approval.turnId))return false;
      const session=authorizedSession(actor,turn.threadId);
      const choice=session&&await readSelection(actor,session,bound.selectionId);
      return !!choice&&choice.policyRevision===bound.policyRevision&&choice.settingsRevision===bound.settingsRevision&&
        choice.permittedTools.some(ref=>ref.capabilityId===approval.capabilityId&&ref.capabilityRevision===approval.capabilityRevision);
    }
    async function pendingBuilderPreparation(approval:AgentApprovalRecord,sessionId:string,turnId:string){
      if(approval.turnId!==turnId||approval.status!=='pending'||approval.expiresAt<=Date.now())return;
      const preparing=approval.capabilityId===stage04ProposalBinding.action&&approval.capabilityRevision===stage04ProposalBinding.revision;
      const generatedRecord=options.extensions?.chatTools?.find(tool=>tool.actionId===approval.capabilityId&&
        tool.write?.capabilityRevision===approval.capabilityRevision)?.ownerRecordApproval;
      if((!preparing&&!generatedRecord)||!await stillPendingWrite(approval))return;
      const [turn,invocation]=await Promise.all([stores.turns.getTurn(turnId),stores.invocations.getInvocation(approval.invocationId)]);
      const session=turn&&authorizedSession(actor,turn.threadId);
      if(!turn||session?.id!==sessionId||turn.status!=='awaiting-approval'||
        invocation?.turnId!==turnId||invocation.actorId!==actor.actorId||invocation.toolCallId!==approval.toolCallId||
        invocation.capabilityId!==approval.capabilityId||invocation.capabilityRevision!==approval.capabilityRevision||
        invocation.argDigest!==approval.argDigest||invocation.effect!=='write'||invocation.status!=='intent'||
        invocation.approvalRequired!==true||invocation.approvalDisposition!=='default-effect-policy'||
        approval.expiresAt<=Date.now()||!await native.stillAuthorized())return;
      return {approvalId:approval.approvalId,expiresAt:approval.expiresAt,
        ...(generatedRecord&&!preparing?{recordTitle:generatedRecord.title}:{})};
    }
    if(syntheticOperator&&native.writeWorkflows.size)syntheticOperator.bind(async intent=>{
      if(!await native.stillAuthorized())throw Error('TORI_SYNTHETIC_WRITE_DECISION_DENIED');
      const approval=await stores.approvals.getApproval(intent.approvalId);
      const invocation=approval&&await stores.invocations.getInvocation(approval.invocationId);
      if(!approval||approval.status!=='pending'||approval.effect!=='write'||approval.actorId!==actor.actorId||
        approval.approvalId!==intent.approvalId||approval.turnId!==intent.turnId||approval.invocationId!==intent.invocationId||
        approval.argDigest!==intent.argDigest||invocation?.argDigest!==approval.argDigest||
        invocation.capabilityId!==approval.capabilityId||invocation.capabilityRevision!==approval.capabilityRevision||
        !await stillPendingWrite(approval))throw Error('TORI_SYNTHETIC_WRITE_DECISION_DENIED');
      const operator=authenticatedActorContext(await stores.actors.get(syntheticChatWriteApprover),syntheticChatWriteApprover);
      return service.decideToolApproval(operator,{approvalId:approval.approvalId,decision:intent.decision});
    });
    function track<T>(operation:Promise<T>):Promise<T> {
      inFlight.add(operation);
      void operation.then(()=>inFlight.delete(operation),()=>inFlight.delete(operation));
      return operation;
    }
    const modelSelection:WorkspaceModelSelection|undefined=liveSelection?{
      view(){
        try{
          const {settingsRevision,modelId,eligibleModelIds}=liveSelection.view(planScope);
          return {revision:settingsRevision,models:eligibleModelIds.map(id=>({id,title:id})),selectedModelId:modelId};
        }catch{return {revision:0,models:[],selectedModelId:null};}
      },
      select(modelId,expectedRevision){liveSelection.select(planScope,{modelId,expectedRevision});},
    }:undefined;
    const extensionNative=native.extensionHost&&native.extensionCandidate&&source?Object.freeze({
      candidate:native.extensionCandidate,selection:Object.freeze({...native.selection,selectionRevision:native.selectionRevision}),
      host:Object.freeze({
        current:()=>closed?undefined:native.extensionHost!.current(),
        async dispatch(request:NativeActionRequest,context:unknown):Promise<NativeActionResult>{
          if(closed)return {ok:false,code:'TORI_EXTENSION_ACTION_UNAVAILABLE',message:'Unavailable extension action.'};
          return track(native.extensionHost!.dispatch(request,context));
        },
      }),
      async readChatToolStatus(subject:Readonly<{actorId:string;workspaceId:string;sessionId:string}>,actionId:string){
        const tool=extensionChatTools.find(item=>item.tool.actionId===actionId)?.tool;
        if(!tool?.requiredProviderCapabilities||closed||subject.actorId!==actor.actorId||
            !visibleSession(subject.sessionId)||!await native.stillAuthorized())return;
        const session=requireSession(subject.sessionId);
        if(session.workspaceId!==subject.workspaceId)return;
        const settings=await owner.settings.view();
        const saved=shared?owner.readSession(session.id).defaultSelectionId??undefined:undefined;
        const route=(await ownerRoute(settings.revision,saved))?.route;
        if(!route)return 'Choose an enabled model in Chat options before asking Builder to prepare a candidate.';
        if(!modelAllows(tool,route)){
          const status=capabilitiesFor(route).nativeTools;
          return status==='unsupported'
            ? 'This model supports chat only in Tori. Choose a model with native tool support in Chat options.'
            : 'Builder tool support has not been verified for this model. Choose a verified model in Chat options.';
        }
        const profileId=shared?owner.readResponder(session.id).profileId:session.profileId;
        const eligible=await eligibleChatTools({...session,profileId},route);
        return eligible.some(item=>item.tool===tool)
          ? 'Ask Builder to prepare a candidate in this chat.'
          : 'Builder is unavailable for the current agent or extension selection.';
      },
      async readExtensionSession(subject:Readonly<{actorId:string;workspaceId:string;sessionId:string}>){
        if(closed||subject.actorId!==actor.actorId||!visibleSession(subject.sessionId)||!await native.stillAuthorized())return;
        try {
          const session=requireSession(subject.sessionId);
          return session.workspaceId===subject.workspaceId?session:undefined;
        }catch{return;}
      },
      readExtensionDocumentSnapshot(id:string,revision:string){
        if(closed)return;
        const key=id+'@'+revision;
        const localState=generated?.workspaceDocuments.get(key);
        const current=native.extensionHost?.current();
        const plan=current?.plan.documentPlans?.[key];
        if(!localState||!current||!plan||plan.documentId!==id||plan.revision!==revision||!plan.sourceDigest||plan.diagnostics.length)return;
        const release={applicationVersion:current.plan.applicationVersion,selectionOccurrence:current.generation,uiSourceDigest:plan.sourceDigest};
        return {release,plan,localState};
      },
      async readExtensionDocument(id:string,revision:string){
        if(!await native.stillAuthorized())return;
        return this.readExtensionDocumentSnapshot(id,revision);
      },
      async resolveBriefModel(subject:Readonly<{actorId:string;workspaceId:string}>){
        if(closed||!ownerConfig||!options.extensions?.briefModelRouteSupported||
          subject.actorId!==actor.actorId||!selectedSessions.some(entry=>entry.workspaceId===subject.workspaceId)||
          !await native.stillAuthorized())return;
        const revision=(await owner.settings.view()).revision;
        const configured=await ownerRoute(revision);
        const adapter=configured?.adapter;
        const mount=readMount();
        const parent=native.activations.find(entry=>entry.profile.profile.id==='tori');
        if(!configured||!adapter||!mount||!parent||!options.extensions.briefModelRouteSupported(configured.route))return;
        const {route,effective}=configured;
        const scopeId='tori-brief-'+randomUUID();
        const choice={
          selectionId:scopeId,settingsRevision:String(revision),policyRevision:'1',
          profileId:'tori',targetActivationVersion:parent.activationVersion,executionVariant:true as const,
          providerConnectionId:route.providerConnectionId,providerId:route.providerId,modelId:route.modelId,
          behaviorMode:effective.selection.modeId,requestedTools:[],permittedTools:[],
        };
        const pinned=prepareExecutionVariant({
          session:{id:scopeId,workspaceId:subject.workspaceId,threadId:scopeId,profileId:'tori'},
          mount,parent,route,choice,
          policy:{revision:'1',settingsRevision:String(revision),activeRoute:route,behaviorModes:[choice.behaviorMode],permittedTools:[]},
          createRegistry:()=>createFixtureRegistry(activeInstructions,false,shared,generated?.chatRefs),
        });
        if(!pinned)return;
        const modelPin=pinned.activation.profile.profile.modelProfile;
        async function assertCurrent(){
          if(closed||!await native.stillAuthorized())throw Error('TORI_BRIEF_MODEL_UNAVAILABLE');
          const latest=await ownerRoute(revision);
          if(!latest||latest.effective.endpoint!==effective.endpoint||latest.route.credentialRef!==route.credentialRef||
            latest.route.routeId!==route.routeId||latest.route.connectionRevision!==route.connectionRevision||
            latest.route.providerId!==route.providerId||latest.route.modelId!==route.modelId||
            latest.route.providerConnectionId!==route.providerConnectionId)
            throw Error('TORI_BRIEF_MODEL_UNAVAILABLE');
        }
        try{
          const credential=await product.credentials.get(route.credentialRef);
          if(credential===undefined)return;
          const model=await adapter.prepare(route.modelId,credential,modelPin,effective.endpoint);
          if(!model||typeof model!=='object'||!('provider' in model)||model.provider!==route.providerId||
             !('modelId' in model)||model.modelId!==route.modelId)return;
          await assertCurrent();
          const modelFactory:NativeModelFactory=async(pin)=>{
            if(pin.provider!==modelPin.provider||pin.routerModel!==modelPin.routerModel||pin.revision!==modelPin.revision||
               pin.providerCredentialVar!==undefined)throw Error('TORI_BRIEF_MODEL_UNAVAILABLE');
            await assertCurrent();
            return model as Awaited<ReturnType<NativeModelFactory>>;
          };
          return Object.freeze({activation:pinned.activation,modelFactory,store:dedicated.store,threadCoordinator,assertCurrent,
            parentProfile:Object.freeze({id:parent.profile.profile.id,revision:parent.profile.profile.revision})});
        }catch{return; /* Do not disclose provider failures or credentials. */}
      },
      async inspect(){
        if(closed||!await native.stillAuthorized())return;
        const mounted=native.host.current();
        const capture=await native.host.inspect();
        if(!mounted?.assembly||!capture.ok||!await native.stillAuthorized()||
          native.host.current()?.generation!==mounted.generation)return;
        return projectAppInspector({descriptionJson:JSON.stringify(capture.artifact),source,installed:{
          freshness:'current',observedGeneration:mounted.generation,generation:mounted.generation,
          releaseVersion:mounted.releaseVersion,appVersion:mounted.plan.applicationVersion,
          structureDigest:capture.artifact.structureDigest,assembly:mounted.assembly,
        }});
      },
    }):undefined;
    const chatAccess=owner.chatAccess;
    const accessPort=chatAccess?{
      async read():Promise<ChatAccessView>{
        if(closed||!await native.stillAuthorized())throw Error('TORI_CHAT_ACCESS_UNAVAILABLE');
        const state=await owner.settings.view();
        const route=(await ownerRoute(state.revision))?.route;
        const currentRevision=chatAccess.revision();
        const subject={workspaceId:owner.workspace.id,profileId:'tori'};
        const effectiveTools=new Set(route?(await eligibleChatTools(subject,route)).map(item=>item.tool):[]);
        const effectiveSkills=new Set(route?(await eligibleChatSkills(subject,route)).map(item=>item.source):[]);
        const profiles=selectableAgents().map(({id,title})=>({id,title}));
        const tools:Record<string,readonly ChatAccessItem[]>={};
        const skills:Record<string,readonly ChatAccessItem[]>={};
        for(const {id:profileId} of profiles){
          const ready=profileId==='tori';
          const project=(kind:ChatAccessKind,id:string,title:string,description:string,
            origin:{title:string;version:string}|undefined,routeSupported:boolean,effective:boolean,approval?:boolean):ChatAccessItem=>{
            const canAssign=ready&&!!origin;
            const isAssigned=canAssign&&assigned(kind,profileId,id);
            return {id,title,description,origin:origin?.title??'Tori',version:origin?.version??'1',
              assigned:isAssigned,effective:ready&&effective,canAssign,...(approval===undefined?{}:{approval}),
              ...(!ready?{reason:'Unavailable for this agent.'}:!canAssign?{reason:'Unavailable in this release.'}:
                !isAssigned?{reason:'Off for this agent.'}:!routeSupported?{reason:'Choose a supported model in chat.'}:
                !effective?{reason:'Unavailable in the current extension selection.'}:{})};
          };
          tools[profileId]=extensionChatTools.map(({tool})=>project('tool',tool.actionId,
            tool.actionId==='tori.builder.prepare'?'Prepare extension candidate':tool.actionId.split('.').at(-1)!.replaceAll('-',' '),
            tool.description,tool.origin,
            !!route&&modelAllows(tool,route),effectiveTools.has(tool),!!tool.write));
          skills[profileId]=extensionChatSkills.map(source=>project('skill',source.id,
            source.skill.name,source.skill.description,source.origin,!!route&&modelAllows(source,route),effectiveSkills.has(source)));
        }
        if(closed||!await native.stillAuthorized()||currentRevision!==chatAccess.revision())
          throw Error('TORI_CHAT_ACCESS_UNAVAILABLE');
        return {revision:currentRevision,agents:profiles,tools,skills};
      },
      async change(command:ChatAccessChange):Promise<ChatAccessView>{
        if(closed||command.agentId!=='tori'||!availableProfile(command.agentId)||
          !await native.stillAuthorized())throw Error('TORI_CHAT_ACCESS_DENIED');
        const known=command.kind==='tool'
          ?extensionChatTools.some(({tool})=>tool.actionId===command.id&&!!tool.origin)
          :extensionChatSkills.some(source=>source.id===command.id&&!!source.origin);
        if(closed||!known)throw Error('TORI_CHAT_ACCESS_DENIED');
        if(!chatAccess.set(command))throw Error('TORI_CHAT_ACCESS_STALE');
        return this.read();
      },
    }:undefined;
    const runtime = Object.freeze({
      ...(accessPort?{chatAccess:accessPort}:{}),
      ...(extensionNative?{extensionNative}:{}),
      ...(ownerBuilderPreparation?{builderPreparation:{
        async read(sessionId:string,turnId:string){
          const pending=[];
          for(const approval of await stores.approvals.listOpenApprovals()){
            const occurrence=await pendingBuilderPreparation(approval,sessionId,turnId);
            if(occurrence)pending.push(occurrence);
          }
          return pending;
        },
        async decide(input:import('../browser/port.ts').BuilderPreparationDecision,isCurrent:()=>boolean){
          const approval=await stores.approvals.getApproval(input.approvalId);
          if(!isCurrent()||!approval||!await pendingBuilderPreparation(approval,input.sessionId,input.turnId))return false;
          const operator=authenticatedActorContext(await stores.actors.get(builderApprover),builderApprover);
          if(!isCurrent()||approval.expiresAt<=Date.now()||!await native.stillAuthorized()||!isCurrent())return false;
          await service.decideToolApproval(operator,{approvalId:approval.approvalId,decision:input.decision});
          return true;
        },
      }}:{}),
      ...(options.extensions?.extensionAgentTurns?{
        async startExtensionAgentTurn(sessionId:string,text:string,pin:Readonly<{
          idempotencyKey:string;applicationReleaseVersion:string;expectedReleaseSelectionRevision:number;requireNoTools:true;
        }>){
          if(pin.requireNoTools!==true||!await native.stillAuthorized()||
            pin.applicationReleaseVersion!==native.selection.releaseVersion||
            pin.expectedReleaseSelectionRevision!==native.selectionRevision)
            throw new Error('TORI_EXTENSION_TURN_SELECTION_DENIED');
          return options.extensions!.extensionAgentTurns!.within(()=>runtime.start(sessionId,text,pin));
        },
        async readExtensionAgentTurn(sessionId:string,turnId:string){
          if(!await native.stillAuthorized())return;
          try{
            const session=requireSession(sessionId);
            const turn=await service.getTurn(actor,turnId);
            if(turn.threadId===session.threadId&&turn.actorId===actor.actorId&&await native.stillAuthorized())return turn;
          }catch{return;}
        },
      }:{}),
      ...(options.guardedTreeDelete?{guardedDelete:{
        async dispatch(input:ArchivedTreeSelection,receiptId:string){
          const selection=native.host.current();
          if(!selection||selection.releaseVersion!==native.selection.releaseVersion)return {status:'unavailable'} as const;
          const reply=await native.host.dispatchOwnerCommand({
            generation:selection.generation,releaseVersion:selection.releaseVersion,actionId:TREE_DELETE_ACTION,
            recordId:input.chatId,confirmationId:receiptId,input,
          },options.guardedTreeDelete!.binding.principal);
          if(!reply.ok)return {status:reply.code==='NATIVE_EFFECT_UNCERTAIN'||reply.code==='NATIVE_OUTPUT_REJECTED'?'unavailable':'refused'} as const;
          const value=reply.value;
          if(!value||typeof value!=='object'||!('status'in value)||(value.status!=='deleting'&&value.status!=='deleted')||
             reply.receipt.ownerConfirmationId!==receiptId||reply.receipt.releaseVersion!==selection.releaseVersion)
              return {status:'unavailable'} as const;
          return {status:value.status};
        },
        async nativeSnapshot(input:{rootId:string;resourceId:string}){
          const {MemoryLibSQL}=await import('@mastra/libsql');
          const nativeStore=await dedicated.store.getStore('memory');
          if(!(nativeStore instanceof MemoryLibSQL))throw Error('TORI_GUARDED_NATIVE_ARCHIVE_UNAVAILABLE');
          return nativeStore.dedicatedConversationTreeLifecycle({verifyArchivedFence:()=>false}).snapshot(input);
        },
      }}:{}),

      get agents(){return selectableAgents();}, hub,installedConversation:native.installedConversation,modelSelection,
      ...(switchProof?.ownerConfig?{
        providerConnections:createProviderConnectionsPort(owner.settings,{
          consentRouteIds:ownerConfig!.adapters.filter(adapter=>adapter.authorization==='sign-in').map(adapter=>adapter.routeId),
          resolveCapabilities:ownerConfig!.adapters.some(adapter=>adapter.describeModel)?(connection,modelId)=>resolveProviderCapabilities(
            connection.routeId,modelId,connection.enabled?'enabled':'disabled',connection.endpoint):undefined,
        }),
        async oneMessageModels(){
          const state=await owner.settings.view();
          const models=eligibleOneMessageModels(state).map(({id,title})=>({id,title}));
          const saved=state.defaultSelection;
          return {revision:state.revision,models,selectedModelId:saved?onceId(saved.connectionId,saved.modelId):null};
        },
        async turnAvailable(sessionId:string){
          const session=requireSession(sessionId);
          const state=await owner.settings.view();
          const configured=await ownerRoute(state.revision,
            shared?owner.readSession(session.id).defaultSelectionId??undefined:undefined);
          if(shared&&!availableProfile(owner.readResponder(sessionId).profileId))return false;
          return !!configured && modeTools(configured.effective.selection.modeId,shared?owner.readResponder(session.id).profileId:session.profileId)!==undefined;
        },
      }:{}),
      ...((planSummary||nativeThinkingPort)?{subscribeReasoning(turn:import('@victframework/runtime').AgentTurnRecord,signal:AbortSignal){
        return turn.admission?portFor(turn.admission)?.subscribe(turn,signal):undefined;
      }}:{}),
      ...((ownerLocal||glmReview)&&versions?{
        orderedTrace,
        settleThinking(sessionId:string,turn:import('@victframework/runtime').AgentTurnRecord){
          return track((async()=>{
            const value=turn.admission?portFor(turn.admission)?.takeSettled(turn):undefined;
            const captured=orderedTrace?.take(turn,turn.status==='completed');
            if(!value&&!captured?.length)return;
            const physicalPath=conversationIdForThreadId(turn.threadId);
            if(!physicalPath||paths?.sessionFor(physicalPath)!==sessionId||turn.actorId!==actor.actorId)return;
            const replies=(await settledTranscript(sessionId,physicalPath)).filter(row=>row.role==='assistant'&&row.replyToRun===turn.turnId);
            if(replies.length!==1)return;
            const row=replies[0]!;
            const observedText=captured?.filter(x=>x.kind==='text').map(x=>x.text).join('');
            const ordered=captured?.some(x=>x.kind!=='text')&&observedText===row.text?captured:undefined;
            if(value||ordered)owner.saveThinking(sessionId,{id:row.id,turnId:turn.turnId},{...(value??{displayKind:'trace' as const,text:''}),...(ordered?{ordered}:{})});
          })());
        },
        readThinking(sessionId:string,history:readonly FixtureMessage[]){
          requireSession(sessionId);
          return owner.readThinking(sessionId,history.flatMap(row=>
            row.role==='assistant'&&row.replyToRun?[{id:row.id,turnId:row.replyToRun}]:[]));
        },
      }:{}),
      // Inspect only the exact source capture of this mounted release.
      inspectNative:source===undefined?undefined:async()=>{
        if(options.extensions&&!await native.stillAuthorized())return {state:'stale'} as const;
        const inspection=await inspectNativeQualification({
          host:native.host,
          expected:{appId,appVersion:build.plan.applicationVersion,
            generation:native.selection.generation,releaseVersion:native.selection.releaseVersion},
          source,isOpen:()=>!closed,
        });
        return options.extensions&&!await native.stillAuthorized()?{state:'stale'} as const:inspection;
      },
      instructions:Object.freeze({
        view:()=>owner.settings.view(),
        setInstructions:(revision:number,instructions:string)=>owner.settings.setInstructions(revision,instructions),
        ...(liveSelection||switchProof?.ownerConfig?{applyInstructions:(revision:number)=>owner.settings.applyInstructions(revision)}:{}),
      }),
            ...(shared?{
        listAgentInstructions:selectableAgents,
        agentManagement:management?Object.freeze({view:agentsView,mutate(input:AgentMutation){
          if(closed)throw new Error('TORI_PROFILE_UNAVAILABLE');
          if('id' in input)editable(input.id);
          management.mutate(input);return agentsView();
        }}):undefined,
        chatMetadata:()=>selectedSessions.filter(session=>visibleSession(session.id)).map(session=>owner.readChatMetadata(session.id)),
        async createConversation(){
          if(closed||!availableProfile(agents[0]!.id))throw new Error('TORI_SESSION_UNAVAILABLE');
          const next=owner.createOwnerChat(agents[0]!.id,'Conversation '+(selectedSessions.length+1));
          sessionById.set(next.id,next);
          selectedSessions.push(next);
          registerRoot(next);
          return next.id;
        },
        async selectConversationModel(sessionId:string,id:string|null,revision:number,stillCurrent:()=>boolean){
          requireSession(sessionId);
          const state=await owner.settings.view();
          if(!stillCurrent()||state.revision!==revision||
             (id!==null&&!eligibleOneMessageModels(state).some(item=>item.id===id)))
            throw new Error('TORI_MODEL_SELECTION_STALE');
          owner.setSessionModel(sessionId,id);
        },
        agentInstructions(profileId:string){
          const port=participantInstructions(profileId);
          return native.nativeDraft?{...port,nativeDraft:native.nativeDraft}:port;
        },
        readTurnAuthor(sessionId:string,turn:import('@victframework/runtime').AgentTurnRecord){
          const session=requireSession(sessionId);
          if(turn.threadId!==session.threadId||!turn.admission)return;
          return management?.executionAuthor(turn.admission.activationVersion,turn.agentProfileVersion) ??
            agents.find(agent=>agent.id===owner.readResponder(sessionId).profileId)?.title;
        },
        async selectResponder(sessionId:string,profileId:string,expectedRevision:number){
          requireSession(sessionId);
          if(sessionUses.has(sessionId)||!availableProfile(profileId)||!owner.selectResponder(sessionId,profileId,expectedRevision))
            throw new Error('TORI_RESPONDER_UNAVAILABLE');
        },
      }:{}),
      sessions:()=>selectedSessions.filter(({id})=>visibleSession(id)&&(!shared||!owner.readChatMetadata(id).archived)).map(({id,profileId,title})=>{
        const responder=shared?owner.readResponder(id):undefined;
        return {id,profileId:responder?.profileId??profileId,title:shared?owner.readChatMetadata(id).title:title,responderRevision:responder?.revision,
          ...(shared?{modelPreferenceId:owner.readSession(id).defaultSelectionId}:{}),
        };
      }),
      modelSwitch:switchProof?Object.freeze({
        async select(expected:number,modelId:typeof switchModels[number]){
          if(closed || !switchModels.includes(modelId)) throw new Error('TORI_SWITCH_QUALIFICATION_DENIED');
          const state=await owner.settings.view();
          return owner.settings.setDefault(expected,{
            connectionId:state.connections[0]?.id,modelId,modeId:switchMode,tools:[],
          });
        },
        async receipt(sessionId:string,turnId:string){
          const session=requireSession(sessionId);
          const turn=await service.getTurn(actor,turnId);
          if(turn.threadId!==session.threadId) throw new Error('TORI_FIXTURE_SCOPE_DENIED');
          return {id:turn.turnId,threadId:turn.threadId,status:turn.status,admission:turn.admission};
        },
      }):undefined,
      ...(paths&&versions?{inlineVersions:{
        active(sessionId:string){ requireSession(sessionId); return paths.active(sessionId)!; },
        async project(sessionId:string,current:readonly FixtureMessage[]){
          requireSession(sessionId);
          return projectInlineVersions({active:paths.active(sessionId)!,pathIds:paths.list(sessionId),current,
            read:id=>settledTranscript(sessionId,id),parent:versions.parent,editOrigin:id=>paths.editOrigin(sessionId,id)});
        },
        archivedTreeScope(sessionId:string,expectedArchiveRevision:number):import('./inline-archive-scope.ts').ToriArchivedTreeScope{
          // Internal review boundary only. Do not route archived chats through
          // requireSession(), which resolves the active version and refuses archives.
          const session=sessionById.get(sessionId);
          if(closed||!session||versionBusy.has(sessionId)||sessionUses.has(sessionId))
            throw new Error('TORI_ARCHIVED_TREE_SCOPE_DENIED');
          const metadata=owner.readChatMetadata(sessionId);
          const root=conversationIdForThreadId(session.threadId);
          if(!root||!metadata.archived||metadata.revision!==expectedArchiveRevision)
            throw new Error('TORI_ARCHIVED_TREE_SCOPE_DENIED');
          const membership=paths.archivedMembership(sessionId,root);
          return Object.freeze({logicalSessionId:sessionId,ownerId:actor.actorId,rootId:session.threadId,
            resourceId:mastraResourceIdForActor(actor.actorId),archiveRevision:metadata.revision,
            members:Object.freeze(membership.map(({id,parentId})=>Object.freeze({id:mastraThreadIdForConversation(id),
              parentId:parentId===null?null:mastraThreadIdForConversation(parentId)})))});
        },
        async select(sessionId:string,pathId:string){
          requireSession(sessionId);
          if(versionBusy.has(sessionId)||sessionUses.has(sessionId)||!paths.own(sessionId,pathId))throw new Error('TORI_VERSION_SCOPE_DENIED');
          paths.select(sessionId,pathId);
        },
        async related(sessionId:string,pathId:string){
          requireSession(sessionId);
          if(!paths.own(sessionId,pathId))throw new Error('TORI_VERSION_SCOPE_DENIED');
          return {parent:await versions.parent(pathId),children:await versions.listChildren(pathId)};
        },
        async save(sessionId:string,input:{requestId:string;sourceId:string;anchorId:string;text:string}):Promise<Awaited<ReturnType<typeof service.startTurn>>>{
          requireSession(sessionId);
          if(versionBusy.has(sessionId)||sessionUses.has(sessionId))throw new Error('TORI_VERSION_BUSY');
          versionBusy.add(sessionId);
          try{
            if(!paths.own(sessionId,input.sourceId)||(await versions.read(input.sourceId)).find(row=>row.id===input.anchorId)?.role!=='user')
              throw new Error('TORI_VERSION_SCOPE_DENIED');
            const intent=paths.begin(sessionId,input);
            const result=await versions.branch({conversationId:input.sourceId,cutoffMessageId:input.anchorId,requestId:input.requestId,includeBranchPoint:false,...(guardedMode?{editInheritedUser:true as const}:{})});
            if(intent.childId!==undefined&&intent.childId!==result.conversationId)throw new Error('TORI_VERSION_SCOPE_DENIED');
            paths.finish(sessionId,input.requestId,result.conversationId,result.parentConversationId);
            try {
            return await runtime.start(sessionId,input.text,{idempotencyKey:'inline-edit.'+createHash('sha256').update(JSON.stringify([sessionId,input.requestId])).digest('hex'),versionSend:versionSend});
            }catch(error){if(paths.active(sessionId)===result.conversationId)paths.select(sessionId,input.sourceId);throw error;}
          }finally{versionBusy.delete(sessionId);}
        },
      }}:{}),
      async start(sessionId:string,text:string,request?:{idempotencyKey:string;expectedSettingsRevision?:string;selectionId?:string;versionSend?:symbol;
        applicationReleaseVersion?:string;expectedReleaseSelectionRevision?:number}){
        const session=requireSession(sessionId);
        if(versionBusy.has(sessionId)&&request?.versionSend!==versionSend)throw new Error('TORI_VERSION_BUSY');
        if(typeof text!=='string'||!text.trim()) throw new Error('TORI_FIXTURE_INPUT_INVALID');
        if(shared&&request?.selectionId)throw new Error('TORI_ONE_MESSAGE_OVERRIDE_UNAVAILABLE');
        const participant=shared?owner.readResponder(session.id).profileId:undefined;
        if(participant!==undefined&&(!availableProfile(participant)||sessionUses.has(sessionId)))
          throw new Error('TORI_RESPONDER_UNAVAILABLE');
        if(participant){
          sessionUses.add(sessionId);
          profileUses.set(participant,(profileUses.get(participant)??0)+1);
        }
        let held=!!participant;
        const release=()=>{
          if(!held||!participant)return;
          held=false;sessionUses.delete(sessionId);
          const remaining=(profileUses.get(participant)??1)-1;
          if(remaining)profileUses.set(participant,remaining);else profileUses.delete(participant);
        };
        try{
        const selectionId=shared?owner.readSession(session.id).defaultSelectionId??undefined:request?.selectionId;
        const settingsRevision=shared?String((await owner.settings.view()).revision):request?.expectedSettingsRevision;
        return await track(service.startTurn(actor,{threadId:session.threadId,input:text,idempotencyKey:request?.idempotencyKey??randomUUID(),
          ...(selectionId?{selectionId}:{}),
          ...(options.extensions?.extensionAgentTurns?.active()&&request?.applicationReleaseVersion&&request.expectedReleaseSelectionRevision!==undefined?
            {applicationReleaseVersion:request.applicationReleaseVersion,expectedReleaseSelectionRevision:request.expectedReleaseSelectionRevision}:{}),
          ...((switchProof||liveSelection) && settingsRevision!==undefined?
            {expectedSettingsRevision:settingsRevision}:{})}).then(result=>{
          track(result.outcomePromise.finally(release));
          return result;
        }));
        }catch(error){release();throw error;}
      },
      async stop(sessionId:string,turnId:string){
        const session=requireSession(sessionId);
        return track((async()=>{
          const turn=await service.getTurn(actor,turnId);
          if(turn.threadId!==session.threadId) throw new Error('TORI_FIXTURE_SCOPE_DENIED');
          const result=await service.cancelTurn(actor,{turnId});
          if(nativeConversation&&(!result.turn||result.turn.turnId!==turnId||(!result.accepted&&!result.duplicate)))
            throw new Error('TORI_NATIVE_STOP_DENIED');
          return result;
        })());
      },
      async history(sessionId:string):Promise<FixtureMessage[]> {
        if(shared)return track(settledTranscript(sessionId));
        const session=requireSession(sessionId);
        return track((async()=>{
          const conversationId=conversationIdForThreadId(session.threadId);
          if(!conversationId) throw new Error('TORI_FIXTURE_SCOPE_DENIED');
          const exported=await exportPort.exportConversationThread(conversationId);
          if(!exported) return [];
          if(exported.actorId!==actor.actorId || exported.conversationId!==conversationId) throw new Error('TORI_FIXTURE_SCOPE_DENIED');
          return exported.messages.flatMap(({seq,role,text,completion})=>role==='user'||role==='assistant'?
            [{id:session.id+':'+seq,role,text,
              ...(role==='assistant'&&(completion==='provider-output-limit'||completion==='provider-stream-dropped')?{completion}:{})}]:[]);
        })());
      },
      close(){
        if(closing) return closing;
        closed=true;
        closing=(async()=>{
          while(inFlight.size) await Promise.allSettled([...inFlight]);
          try {
            await Promise.allSettled(preparedAgents.map(item=>item.productAgent.flush()));
          } finally {try {await workflowCleanup?.();} finally {try {await dedicated.close();} finally {try{stores.close();}finally{try{branchPaths?.close();}finally{product.close();}}}}}
        })();
        return closing;
      },
    });
    return runtime;
  } catch(error) {
    try {await workflowCleanup?.();}finally{try {await memory?.close();}finally{try{control?.close();}finally{try{branchPaths?.close();}finally{product.close();}}}}
    throw error;
  }
}
