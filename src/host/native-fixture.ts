import {createSkillCatalog} from './skill-catalog.ts';
import {skillHelperNames, skillPolicyForTurn, type SkillHelper} from '../settings/skill-library.ts';
import {ModelRouterLanguageModel} from '@mastra/core/llm';
import {MemoryLibSQL} from '@mastra/libsql';
import {createOwnerWorkingMemoryController,ownerWorkingMemoryBinding} from './owner-working-memory.ts';
import {parseWorkingMemorySelection,strictWorkingMemoryMarker,workingMemoryModelLabel,workingMemorySelection,
  workingMemoryTicket} from './working-memory-egress.ts';
import * as installedMastra from '@victframework/mastra';
import {createExactFileAttachmentModel,exactFileRoute,installedExactFileRoute,installedPngAttachmentRoute,readCurrentAttachment,readCurrentPng,sameCurrentFiles,sameCurrentPng,sameFileRefs,
  createExactPdfAttachmentModel,exactPdfRoute,pdfAttachmentValidation,readCurrentPdf,sameCurrentPdf,
  type FileAttachmentMedia,type ConversationAttachmentPdfs,type ConversationAttachmentFiles,type ConversationAttachmentPngs,type ConversationFileSend} from './file-attachment-admission.ts';
import type {SessionBinding} from './admission.ts';
import type {AgentTurnFileRef} from '@victframework/runtime';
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
import { PLAN_SIGN_IN_ROUTE } from './chatgpt-plan-provider.ts';
import { CHAT_RESOURCE, chatAuthoringContracts, chatContracts, CHAT_PERMISSION, createChatManagementAdapter } from './chat-management.ts';
import { conversationCompilerCatalog, conversationContracts, prepareInstalledConversation } from './installed-conversation.ts';
import { parse, stringify } from 'yaml';
import { createPlanModelSelection, type PlanSelectionScope } from './plan-model-selection.ts';
import type { WorkspaceModelSelection } from './workspace-projection.ts';
import {createOrderedTurnTrace} from './ordered-turn-trace.ts';
import {settleReplyScopedThinking} from './reply-bound-thinking.ts';
import { createPlanSummaryPort } from './plan-summary-port.ts';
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
const sceneCardInstructions='You are Tori. Respond concisely to the owner. Claim that an interactive card is shown only if a tool in this turn reports offered: true. If the owner asks for an interactive choice and no card was offered, say the card is unavailable and offer a plain-text alternative. Do not mention cards in unrelated replies. If a card was offered, point to the card and do not invent or replace its options.';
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

type ExtensionRoute=Readonly<{routeId:string;providerId:string;modelId:string}>;
type ExtensionChatSubject=Readonly<{
  stillToolCurrent?:()=>boolean;
  actorId:string;workspaceId:string;profileId:string;releaseVersion:string;selectionRevision:number;
}>;
/** Native admission only. No provider selection comes from tool arguments. */
export type NativeChatModelAdmission=Readonly<{
  settingsRevision:number;selectionId:string;authorizes:()=>Promise<boolean>;
}>;
export interface NativeWorkspaceChatTool {
  readonly actionId:string;
  readonly description:string;
  readonly input?:Contract;
  acceptResult?(subject:ExtensionChatSubject & Readonly<{sessionId:string;threadId:string;turnId:string;epoch?:string;signal?:AbortSignal}>,result:NativeActionResult):unknown|Promise<unknown>;
  /** Host-derived stable effect policy token; undefined means this tool cannot be admitted. */
  admissionEpoch?():string|undefined;
  readonly bindChatModel?:true;
  modelRouteSupported(route:ExtensionRoute):boolean;
  eligible(subject:ExtensionChatSubject):Promise<boolean>;
  invoke(subject:ExtensionChatSubject & Readonly<{sessionId:string;threadId:string;turnId:string;epoch?:string;signal?:AbortSignal;chatModel?:NativeChatModelAdmission}>,input:unknown):NativeActionResult|Promise<NativeActionResult>;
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
  readonly staticReads?:readonly Readonly<{id:string;extensionId:string;revision:'1';profiles:readonly string[];digest:string;
    title:string;description:string;inputSchema:Readonly<Record<string,unknown>>}>[];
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

type NativeAuthoringComposition=Pick<NativeWorkspaceExtensions,'modules'|'catalog'|'workspaceDocuments'> & Readonly<{
  chatActionIds:readonly string[];
  staticReads:readonly Readonly<{id:string;profiles:readonly string[]}>[];
}>;
function ordinaryAuthoringComposition(extensions?:NativeWorkspaceExtensions):NativeAuthoringComposition|undefined{
  if(!extensions)return;
  return {
    modules:extensions.modules,catalog:extensions.catalog,workspaceDocuments:extensions.workspaceDocuments,
    chatActionIds:registeredChatTools(extensions).map(tool=>tool.actionId),
    staticReads:(extensions.staticReads??[]).map(({id,profiles})=>({id,profiles})),
  };
}

async function compileNativeConversation(directory:string,authorizedPlan?:Route,toolQualification=false,shared=false,inlineReview=false,treeDelete=false,extensions?:NativeAuthoringComposition,ordinarySceneGrant=false){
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
    const chatRefs=(extensions?.chatActionIds??[]).map(id=>({id,revision:'1'}));
    if(chatRefs.length){
      const profileFile=join(root,'declarations','tori.yaml');
      const profileModule=parse(readFileSync(profileFile,'utf8'));
      const profile=profileModule.agents.find(({id}:{id:string})=>id==='tori');
      if(!profile||profile.capabilities?.length)throw new Error('TORI_EXTENSION_CHAT_PROFILE_INVALID');
      // Generated composition only: the installed native source pins include
      // the capability ceiling, not an instruction or a grant.
      const staticReads=extensions?.staticReads??[];
      const forProfile=(profileId:string,ref:{id:string})=>{
        const row=staticReads.find(row=>row.id===ref.id);
        return row?row.profiles.includes(profileId):profileId==='tori'||ref.id==='tori.scene-review.card.offer';
      };
      profile.capabilities=chatRefs.filter(ref=>forProfile('tori',ref));
      // Existing workflow module may also declare the exact same capability.
      // These agent-tool references point to the installed workflow action IDs.
      profileModule.capabilityRefs=[...(profileModule.capabilityRefs??[]),...chatRefs];
      writeFileSync(profileFile,stringify(profileModule,{aliasDuplicateObjects:false}),'utf8');
      const reviewerRefs=ordinarySceneGrant?chatRefs.filter(ref=>forProfile('tori.reviewer',ref)):[];
      if(reviewerRefs.length){
        // A native capability ceiling is not a grant. No ordinary variant can
        // activate it without a current exact owner Settings grant.
        const file=join(root,'declarations','reviewer.yaml');
        const module=parse(readFileSync(file,'utf8'));
        const reviewer=module.agents.find(({id}:{id:string})=>id==='tori.reviewer');
        if(!reviewer||reviewer.capabilities?.length)throw Error('TORI_EXTENSION_CHAT_PROFILE_INVALID');
        reviewer.capabilities=reviewerRefs;
        writeFileSync(file,stringify(module,{aliasDuplicateObjects:false}),'utf8');
      }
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

function activateNativeAuthoringProfiles(build:NativeWorkspaceBuild,instructions:string,toolQualification:boolean|undefined,
  shared:boolean|undefined,chatRefs:readonly Readonly<{id:string;revision:string}>[]|undefined){
  const registry=createFixtureRegistry(instructions,toolQualification,shared,chatRefs);
  return build.candidate.assembly.agents.map(profile=>{
    registry.registerProfile(profile);
    return registry.activateAgentProfile({id:profile.id,revision:profile.revision});
  });
}

/** Private offline proof seam. Does not accept an owner workspace or open any
 * native runtime/store. Caller supplies a reviewed, kit-verified static
 * authoring composition; no HTTP or ordinary approval entry uses this export. */
export async function compileSceneReviewMigrationAuthoring(
  scratch:string, authoring:NativeAuthoringComposition,
){
  if(authoring.chatActionIds.length!==1||authoring.chatActionIds[0]!=='tori.scene-review.card.offer'||
     authoring.staticReads.length!==0||authoring.modules.length!==6||
     authoring.modules.some(row=>row.extensionId!=='tori.scene-review'))
    throw Error('TORI_MIGRATION_AUTHORING_UNSUPPORTED');
  const {build,chatRefs}=await compileNativeConversation(scratch,undefined,false,true,true,false,authoring,true);
  const agentActivations=activateNativeAuthoringProfiles(build,sceneCardInstructions,false,true,chatRefs);
  const {plan,candidate}=build;
  if(plan.applicationId!==candidateAppId||candidate.assembly.workflows.length!==6||candidate.assembly.triggers.length!==0)
    throw Error('TORI_MIGRATION_AUTHORING_UNSUPPORTED');
  return {build,agentActivations,releaseManifest:{
    schema:APPLICATION_RELEASE_SCHEMA,applicationId:candidateAppId,applicationRevision:candidate.declaration.revision,
    applicationVersion:plan.applicationVersion,renderer:{id:'tori.headless-fixture',revision:'1'},
    dataAdapter:{id:'tori.workspace.authoring-runtime',revision:'1'},victCompatibility:'^0.1.0',
  } as const};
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
  const activations=activateNativeAuthoringProfiles(build,instructions,context.toolQualification,context.sharedConversation,context.chatRefs);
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
  for(const ref of context.chatRefs??[]){
    const registration=preparedWorkflows?.workflows.find(({actionId})=>actionId===ref.id);
    const authored=candidate.assembly.workflows.find(({actionId})=>actionId===ref.id);
    const stored=registration&&await registration.catalog.get(registration.activationVersion);
    const canonical=stored?JSON.parse(stored.canonicalManifest):undefined;
    const allBindings=canonical?.bindings&&typeof canonical.bindings==='object'?Object.values(canonical.bindings):[];
    if(!authored||authored.agent?.id!=='tori'||authored.agent.revision!=='1'||
      !allBindings.length||allBindings.some(binding=>{
        const effect=(binding as {effect?:unknown}|null)?.effect;
        return effect!=='pure'&&effect!=='read';
      }))throw new Error('TORI_EXTENSION_CHAT_READ_BINDING_REQUIRED');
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
  const extensionMarker=Symbol('tori-native-extension-dispatch');
  const actions=new Set([...candidate.assembly.workflows.map(workflow=>workflow.actionId),...extensionAgentActions.map(row=>row.actionId)]);
  type Wrapped=Readonly<{marker:symbol;request:NativeActionRequest;context:unknown}>;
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
        const actor=await extensions.authorizeDispatch({
          request,context:context.context,selectionRevision,releaseVersion:extensionCandidate!.releaseVersion,
        });
        return actor&&await stillAuthorized()?actor:undefined;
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
      return host.dispatch(request,{marker:extensionMarker,request,context});
    },
  });
  return {
    host,selection,selectionRevision,activations,extensionHost,extensionCandidate,stillAuthorized,
    installedConversation:installed?.bind(host),nativeDraft:installed?.bindDraft(host),
  };
}

export interface FixtureMessage {
  readonly recordedFiles?:import('../browser/port').RecordedFileReceipt;
  readonly replyToRun?: string;
  readonly id:string;
  readonly role:'user'|'assistant';
  readonly text:string;
  readonly author?:string;
  readonly completion?:'provider-output-limit'|'provider-stream-dropped';
}

interface RuntimeOptions {
  readonly fileAttachmentStore?:ConversationAttachmentFiles;
  readonly pdfAttachmentStore?:ConversationAttachmentPdfs;
  readonly pngAttachmentStore?:ConversationAttachmentPngs;
  readonly directory:string;
  readonly vaultKey:Uint8Array;
  readonly extensions?:NativeWorkspaceExtensions;
  readonly assignedDiscoveryHelperRevision?:(profileId:string,helperName:'search_tools'|'load_tool',releaseVersion:string,occurrence:number)=>number|undefined;
  readonly assignedSkillHelperRevision?:(profileId:string,helperName:SkillHelper,releaseVersion:string,occurrence:number)=>number|undefined;
  readonly assignedToolRevision?:(profileId:string,toolId:string,nativeRevision:string,
    releaseVersion:string,occurrence:number)=>number|undefined;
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
  nativeRegistry?:true;
  normalizeEndpoint?:(input:string)=>string;
  authorization?:'sign-in';
  models:SettingsCatalog['routes'][number]['models'];
  describeModel?(modelId:string):InstalledModelCapabilities|undefined;
  probe(modelId:string,secret:string,endpoint?:string):Promise<CredentialCheck>;
  prepare(modelId:string,secret:string,pin:ModelPin,endpoint?:string,authorizes?:()=>Promise<boolean>):ReturnType<NativeModelFactory>|Promise<ReturnType<NativeModelFactory>>;
}>;

/** Host-only registered adapters. A UI request selects IDs, not executable
 * adapters or endpoints. The tracked declaration is never rewritten per connection. */
export function openOwnerConfiguredNativeConversation(options:RuntimeOptions & {
  adapters:readonly OwnerProviderAdapter[];
  modeId:string;
  providerApprovedSummary?:PlanSummary;
  nativeThinking?:PlanSummary;
  sharedConversation?:boolean;
  standardOwnerLocal?:true;
  experimentalInlineVersionReview?:true|'approved-development-glm'|'guarded-synthetic-fresh'|'guarded-synthetic-reopen'|'guarded-owner-local-settings';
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
    models:Object.freeze(adapter.models.map(({id,purpose,admission,thinking})=>Object.freeze({id,
      ...(purpose?{purpose}:{}),...(admission?{admission}:{}),...(thinking?{thinking:Object.freeze([...thinking])}:{})}))),
  }))),modeId:options.modeId,sharedConversation:options.sharedConversation,standardOwnerLocal:options.standardOwnerLocal,experimentalInlineVersionReview:options.experimentalInlineVersionReview}},true,undefined,options.providerApprovedSummary,false,options.nativeThinking);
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
  readonly ownerConfig?:Readonly<{adapters:readonly OwnerProviderAdapter[];modeId:string;sharedConversation?:boolean;standardOwnerLocal?:true;experimentalInlineVersionReview?:true|'approved-development-glm'|'guarded-synthetic-fresh'|'guarded-synthetic-reopen'|'guarded-owner-local-settings'}>;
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
  const shared=ownerConfig?.sharedConversation===true;
  const standardOwnerLocal=ownerConfig?.standardOwnerLocal===true;
  if(standardOwnerLocal&&(!shared||ownerConfig?.experimentalInlineVersionReview!==undefined||
     options.beforeStream||options.guardedTreeDelete||options.dedicatedDeletionStartup||
     ownerConfig.adapters.some(adapter=>adapter.providerId===OFFLINE_MODEL_PROVIDER)))
    throw Error('TORI_STANDARD_LOCAL_AUTHORITY_REQUIRED');
  const inlineReview=standardOwnerLocal||ownerConfig?.experimentalInlineVersionReview!==undefined;
  const glmReview=ownerConfig?.experimentalInlineVersionReview==='approved-development-glm';
  const ownerLocal=ownerConfig?.experimentalInlineVersionReview==='guarded-owner-local-settings';
  const retainOwnerDisplay=standardOwnerLocal||ownerLocal||glmReview;
  if(ownerLocal!==(options.guardedTreeDelete?.ownerLocalSettings===true))throw Error('TORI_GUARDED_NATIVE_ARCHIVE_UNAVAILABLE');
  const guardedInline=ownerConfig?.experimentalInlineVersionReview==='guarded-synthetic-fresh'?'initialize-fresh':
    ownerConfig?.experimentalInlineVersionReview==='guarded-synthetic-reopen'?'reopen-existing':undefined;
  if(options.guardedTreeDelete&&(!inlineReview||glmReview!==(options.guardedTreeDelete.developmentGlm===true)||guardedInline||!options.dedicatedDeletionStartup||
     !verifyDedicatedBranchTreeReview(options.directory,options.dedicatedDeletionStartup)))throw Error('TORI_GUARDED_NATIVE_ARCHIVE_UNAVAILABLE');
  if(inlineReview&&!standardOwnerLocal&&(!shared||!ownerConfig?.adapters.length||ownerConfig.adapters.some(adapter=>ownerLocal?adapter.providerId===OFFLINE_MODEL_PROVIDER:glmReview?(adapter.routeId!=='mastra-api:zai-coding-plan'||adapter.models.length!==1||adapter.models[0]?.id!=='glm-5.3-flash'):adapter.providerId!==OFFLINE_MODEL_PROVIDER)))
    throw new Error('TORI_INLINE_REVIEW_OFFLINE_ONLY');
  const guardedMode=options.guardedTreeDelete?.mode??guardedInline;
  const adapters=new Map(ownerConfig?.adapters.map(adapter=>[adapter.routeId,adapter] as const));
  const modeId=ownerConfig?.modeId??switchMode;
  const activeInstructions=ownerConfig
    ? options.extensions?.chatTools?.some(tool=>tool.acceptResult)
      ? sceneCardInstructions
      : planInstructions
    : offlineInstructions;
  const product:ReturnType<typeof openToriProductState>=openToriProductState({directory:options.directory,vaultKey:options.vaultKey,
    ownerActorId:ownerId,sharedConversation:shared,...(standardOwnerLocal?{localSkillLibrary:true as const}:{}),...(retainOwnerDisplay?{retainDisplayDiagnostics:true as const}:{}),dedicatedDeletionStartup:options.dedicatedDeletionStartup,...(options.guardedTreeDelete?{guardedBranchTreeReview:true as const}:{}),catalog:switchProof?{
      routes:ownerConfig?ownerConfig.adapters.map(({routeId,models,label,probesWithModel,normalizeEndpoint,nativeRegistry})=>({id:routeId,models,label,probesWithModel,customEndpoint:!!normalizeEndpoint,nativeRegistry})):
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
    const generated=nativeConversation?await compileNativeConversation(options.directory,liveSelection?route:undefined,toolQualification,shared,inlineReview,options.guardedTreeDelete!==undefined,ordinaryAuthoringComposition(options.extensions),standardOwnerLocal):undefined;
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
      appId,alias:standardOwnerLocal?'tori-local':plan?'tori-local-plan-qualification':'tori-local-native-fixture',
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
    const localSkills=owner.skills?.();
    const skillCatalog=localSkills?createSkillCatalog(localSkills,()=>agents.map(({id,title})=>
      ({id,title,available:!closed&&availableProfile(id)})),()=>!closed&&standardOwnerLocal&&!!options.assignedSkillHelperRevision):undefined;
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
    function recordedAttachmentKind(receipt:import('@victframework/runtime').AgentTurnRecord):FileAttachmentMedia|undefined{
      const selection=receipt.admission?.selectionId;
      return selection?.startsWith('file-pdf.switch.')?'pdf':selection?.startsWith('file-png.switch.')?'png':
        selection?.startsWith('file.switch.')?'text':undefined;
    }
    function recordedAttachmentFiles(session:{id:string;threadId:string;workspaceId:string},receipt:import('@victframework/runtime').AgentTurnRecord){
      const kind=recordedAttachmentKind(receipt),store=options.fileAttachmentStore;
      const binary=kind==='png'?options.pngAttachmentStore:kind==='pdf'?options.pdfAttachmentStore:undefined;
      const refs=receipt.admission?.fileRefs;
      if(!standardOwnerLocal||!kind||(kind==='text'?!store:!binary)||!refs?.length||receipt.status!=='completed'||receipt.actorId!==actor.actorId||
         session.workspaceId!==owner.workspace.id)return;
      const original=conversationIdForThreadId(receipt.threadId);
      if(receipt.threadId!==session.threadId&&(!original||paths?.sessionFor(original)!==session.id))return;
      const scope={ownerId:actor.actorId,workspaceId:session.workspaceId,conversationId:session.id};
      const current=()=>{
        try{return !closed&&visibleSession(session.id)&&requireSession(session.id).threadId===session.threadId;}
        catch{return false;}
      };
      if(binary){
        // Binary bodies are immutable: no edit/replacement in place. A remove
        // tombstones the revision and immediately withholds its receipt link.
        if(refs.length!==1||!current())return;
        try{
          const [ref]=refs;
          const row=binary.list({scope,allow:()=>current()}).find(item=>item.fileId===ref.fileId&&
            item.revision===ref.revision&&item.state==='present');
          if(row&&current())return {turnId:receipt.turnId,files:[{fileId:row.fileId,revision:row.revision,
            name:row.name,mediaType:row.mediaType}]};
        }catch{/* Withhold a missing or unauthorized body. */}
        return;
      }
      if(!store)return;
      const files=refs.flatMap(ref=>{
        try{
          const row=store.describeHistorical({scope,allow:(value,op,expected)=>op==='read-history'&&
            value.ownerId===scope.ownerId&&value.workspaceId===scope.workspaceId&&value.conversationId===scope.conversationId&&
            expected?.fileId===ref.fileId&&expected.revision===ref.revision&&current()},ref);
          return [{fileId:row.fileId,revision:row.revision,name:row.name}];
        }catch{return [];}
      });
      if(files.length&&current())return {turnId:receipt.turnId,files};
    }
    async function settledTranscript(sessionId:string,pathId?:string,showRecorded=false):Promise<FixtureMessage[]> {
      const session=requireSession(sessionId);
      const conversationId=pathId??conversationIdForThreadId(session.threadId);
      if(!conversationId)throw new Error('TORI_FIXTURE_SCOPE_DENIED');
      if(versions){
        const messages:FixtureMessage[]=[];
        const show=showRecorded&&await native.stillAuthorized();
        for(const row of await versions.read(conversationId)){
          const label=agents.find(agent=>agent.id===row.participantId)?.title ??
            management?.author(row.participantId,row.activationVersion,row.agentProfileVersion);
          if(!label)continue;
          let recordedFiles:FixtureMessage['recordedFiles'];
          if(show&&row.role==='user'){
            try{recordedFiles=recordedAttachmentFiles(session,await service.getTurn(actor,row.turnId));}catch{/* Withhold mismatched receipt. */}
          }
          messages.push({id:row.id,role:row.role,text:row.text,
            ...(recordedFiles?{recordedFiles}:{}),...(row.role==='assistant'?{author:label,replyToRun:row.turnId}:{})});
        }
        return messages;
      }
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
        const recordedFiles=showRecorded&&row.role==='user'&&await native.stillAuthorized()?recordedAttachmentFiles(session,receipt):undefined;
        messages.push({id:session.id+':'+row.seq,role:row.role,text:row.text,...(recordedFiles?{recordedFiles}:{}),
          ...(row.role==='assistant'?{author:label,replyToRun:pin.turnId}:{})});
      }
      return messages;
    }
    type ThinkingTurn=Parameters<Parameters<typeof createPlanSummaryPort>[0]['resolveWorkspaceId']>[0];
    const resolveThinkingAuthority=(turn:ThinkingTurn)=>{
      if(turn.actorId!==actor.actorId)return;
      try{
        const pathId=conversationIdForThreadId(turn.threadId);
        const id=pathId&&paths?paths.sessionFor(pathId):undefined;
        const session=paths?(id?sessionById.get(id):undefined):owner.resolveThread(turn.threadId);
        if(!session||!sessionById.has(session.id)||!visibleSession(session.id))return;
        // Selection means this owner's active version of this session, not browser focus.
        // An authorized reply in another open chat remains an independent run.
        if(paths&&paths.active(session.id)!==pathId)return;
        const metadata=shared?owner.readChatMetadata(session.id):undefined;
        if(metadata?.archived)return;
        const responder=shared?owner.readResponder(session.id):undefined;
        const selection=owner.readSession(session.id).defaultSelectionId;
        return {workspaceId:session.workspaceId,sessionId:session.id,
          revision:JSON.stringify([session.id,pathId??session.threadId,metadata?.revision??0,responder?.profileId,responder?.revision??0,selection])};
      }catch{/* No foreign thread details are surfaced. */}
    };
    const resolveThinkingWorkspace=(turn:ThinkingTurn)=>resolveThinkingAuthority(turn)?.workspaceId;
    // A committed Settings write can replace the effective authorization
    // without changing a chat's selected connection/model identity.
    const resolveScopeRevision=(turn:ThinkingTurn)=>{
      const scope=resolveThinkingAuthority(turn);
      return scope&&(ownerConfig?JSON.stringify([scope.revision,owner.readSettingsRevision()]):scope.revision);
    };
    const displaySettingsCurrent=(admission?:{settingsRevision:string})=>{
      try{return !ownerConfig||String(owner.readSettingsRevision())===admission?.settingsRevision;}catch{return false;}
    };
    const orderedTrace=(retainOwnerDisplay)&&versions?createOrderedTurnTrace():undefined;
    const planSummary=(liveSelection||ownerConfig)&&summary?
      createPlanSummaryPort({...summary,resolveWorkspaceId:resolveThinkingWorkspace,resolveScopeRevision,observeReasoning:orderedTrace?.reason,...(retainOwnerDisplay?{diagnosticKind:'summary' as const}:{})}):undefined;
    const nativeThinkingPort=ownerConfig&&nativeThinking?
      createPlanSummaryPort({...nativeThinking,resolveWorkspaceId:resolveThinkingWorkspace,resolveScopeRevision,displayKind:'reasoning',observeReasoning:orderedTrace?.reason,...(retainOwnerDisplay?{diagnosticKind:'reasoning' as const}:{})}):undefined;
    const portFor=(binding:{readonly providerId:string;readonly modelId:string;readonly allowedTools:readonly unknown[]})=>
      [planSummary,nativeThinkingPort].find(port=>
        port?.binding.route.provider===binding.providerId&&port.binding.route.model===binding.modelId);
    const resolveProviderCapabilities=createProviderCapabilityProjection(adapters,(provider,model,format)=>{
      const port=format==='summary'?planSummary:nativeThinkingPort;
      return port?.binding.route.provider===provider&&port.binding.route.model===model?port.binding.source:undefined;
    });
    const denyTool=async()=>{throw new Error('TORI_FIXTURE_TOOLS_DENIED');};
    const extensionChatTools=registeredChatTools(options.extensions).map(tool=>{
      const ref=generated?.chatRefs.find(candidate=>candidate.id===tool.actionId);
      if(!ref)throw Error('TORI_EXTENSION_CHAT_TOOL_INACTIVE');
      const definition=defineCapability({
        ...ref,effect:'read',description:tool.description,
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
    const capabilityBridge:MastraTurnExecutorDeps['capabilityBridge']=toolQualification||extensionChatTools.length?{
      resolveCapability:(id,revision)=>toolQualification?fixtureTools.find(tool=>tool.id===id&&tool.revision===revision):
        extensionChatTools.find(item=>item.definition.id===id&&item.definition.revision===revision)?.definition,
      async invoke(cap,arg,ctx){
        if(toolQualification&&fixtureTools.some(tool=>cap===tool))
          return cap.invoke(arg,ctx as Parameters<typeof fixtureTool.invoke>[1]);
        const selected=extensionChatTools.find(item=>item.definition===cap);
        const parsed=selected?.definition.input?.parse(arg);
        if(!selected||!native.extensionHost||!parsed?.ok) return denyTool();
        const trusted=ctx as typeof ctx & {victTurnId?:string;victActorId?:string;signal?:AbortSignal};
        if(trusted.victActorId!==actor.actorId||!trusted.victTurnId||trusted.signal?.aborted||!await native.stillAuthorized())
          return denyTool();
        const turn=await service.getTurn(actor,trusted.victTurnId);
        const binding=turn.admission;
        if(turn.status!=='running'||!binding||binding.applicationReleaseVersion!==native.selection.releaseVersion||
          binding.releaseSelectionRevision!==native.selectionRevision||
          !binding.allowedTools.some(ref=>ref.capabilityId===selected.ref.capabilityId&&ref.capabilityRevision===selected.ref.capabilityRevision))return denyTool();
        const session=authorizedSession(actor,turn.threadId);
        const configured=await ownerRoute(Number(binding.settingsRevision),binding.selectionId);
        if(!configured||!session||configured.route.providerId!==binding.providerId||
          configured.route.modelId!==binding.modelId||configured.route.providerConnectionId!==binding.providerConnectionId)return denyTool();
        async function pin(){
          const currentChoice=await readSelection(actor,session!,binding!.selectionId);
          if(!currentChoice||currentChoice.policyRevision!==binding!.policyRevision||currentChoice.settingsRevision!==binding!.settingsRevision)return;
          const eligible=await eligibleChatTools(session!,configured!.route);
          const stamp=discoveryBoundPolicy(policyWithChat(currentChoice.basePolicyRevision??currentChoice.policyRevision,eligible),
            discoveryAdmissionStamp(session!,configured!.route,binding!.allowedTools));
          if(stamp!==binding!.policyRevision)return;
          return eligible.find(item=>item.tool===selected.tool);
        }
        // A UI offer may become unavailable mid-turn. It yields inert model
        // text, never an interactive card or an effect, after revocation.
        const unavailable=()=>selected.tool.acceptResult?{offered:false}:denyTool();
        const admitted=await pin();
        if(!admitted||trusted.signal?.aborted)return unavailable();
        const settingsRevision=Number(binding.settingsRevision),selectionId=binding.selectionId;
        const sessionConnectionCurrent=()=>{
          // A standard chat always uses its saved preference (or default if unset).
          // Re-reading a forced selectionId alone would miss changed chat preferences.
          const preference=shared?owner.readSession(session.id).defaultSelectionId:undefined;
          return !shared||((preference??'')===(selectionId.startsWith('once.')?selectionId:''));
        };
        const chatModel:NativeChatModelAdmission|undefined=selected.tool.bindChatModel?Object.freeze({settingsRevision,selectionId,async authorizes(){
          if(!shared||closed||trusted.signal?.aborted||!sessionConnectionCurrent()||!await native.stillAuthorized())return false;
          const currentTurn=await service.getTurn(actor,turn.turnId);
          if(currentTurn.status!=='running'||!await pin())return false;
          const latest=await ownerRoute(settingsRevision,selectionId);
          const active=authorizedSession(actor,turn.threadId);
          return !!latest&&latest.effective.endpoint===configured.effective.endpoint&&
            latest.route.routeId===configured.route.routeId&&latest.route.credentialRef===configured.route.credentialRef&&
            latest.route.connectionRevision===configured.route.connectionRevision&&
            latest.route.providerConnectionId===configured.route.providerConnectionId&&
            latest.route.providerId===configured.route.providerId&&latest.route.modelId===configured.route.modelId&&
            !!active&&active.id===session.id&&active.workspaceId===session.workspaceId&&
            active.profileId===session.profileId&&active.responderRevision===session.responderRevision&&
            active.activationRootId===session.activationRootId&&visibleSession(active.id)&&
            (!shared||!owner.readChatMetadata(active.id).archived)&&sessionConnectionCurrent()&&
            !closed&&!trusted.signal?.aborted&&owner.readSettingsRevision()===settingsRevision;
        }}):undefined;
        const subject={
          actorId:actor.actorId,workspaceId:session.workspaceId,profileId:session.profileId,chatModel,
          releaseVersion:native.selection.releaseVersion,selectionRevision:native.selectionRevision,
          sessionId:session.id,threadId:turn.threadId,turnId:turn.turnId,
          ...(admitted.assignmentRevision===undefined?{}:{stillToolCurrent:()=>!closed&&
            selected.tool.admissionEpoch?.()===admitted.epoch&&
            options.assignedToolRevision?.(session.profileId,selected.ref.capabilityId,selected.ref.capabilityRevision,
              native.selection.releaseVersion,native.selectionRevision)===admitted.assignmentRevision}),
          ...(admitted.epoch===undefined?{}:{epoch:admitted.epoch}),...(trusted.signal?{signal:trusted.signal}:{}),
        };
        let result:NativeActionResult;
        try{result=await track(Promise.resolve(selected.tool.invoke(subject,parsed.value)));}
        catch{return unavailable();}
        if(trusted.signal?.aborted||!await native.stillAuthorized()||!(await pin()))return unavailable();
        if(!result.ok||result.receipt?.actionId!==selected.tool.actionId||result.receipt.releaseVersion!==native.selection.releaseVersion||
           result.receipt.generation!==native.selection.generation||result.receipt.runStatus!=='completed')return unavailable();
        if(!selected.tool.acceptResult)return result.value;
        try{
          if(subject.stillToolCurrent?.()===false)return unavailable();
          const accepted=await selected.tool.acceptResult(subject,result);
          return subject.stillToolCurrent?.()===false?unavailable():accepted;
        }
        catch{return unavailable();}
      },
      recordInvocationIntent:args=>service.recordToolInvocationIntent(args),
      claimInvocationRun:args=>stores.invocations.claimInvocationRun(args),
      settleInvocationRun:args=>stores.invocations.settleInvocationRun(args),
      settleInvocationPending:args=>stores.invocations.settleInvocationPending(args),
      reconcileAbandonedRun:args=>stores.invocations.reconcileAbandonedRun(args),
      requestApproval:args=>service.requestApproval(args),
      consumeApproval:args=>service.consumeApproval(args),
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
          return adapter && (adapter.normalizeEndpoint ? !!connection.endpoint : adapter.models.some(model=>model.id===modelId&&model.admission!=='unsupported-id'&&model.purpose!=='embedding'));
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
    async function eligibleChatTools(session:Readonly<{workspaceId:string;profileId:string;activationRootId?:string}>,route:ExtensionRoute){
      if(options.extensions?.extensionAgentTurns?.active()||!extensionChatTools.length||session.activationRootId||
         (standardOwnerLocal?!agents.some(agent=>agent.id===session.profileId):session.profileId!=='tori')||
         !await native.stillAuthorized())return [];
      const eligible=await Promise.all(extensionChatTools.map(async item=>{
        try{
          const assignment=()=>options.assignedToolRevision?.(session.profileId,item.ref.capabilityId,item.ref.capabilityRevision,
            native.selection.releaseVersion,native.selectionRevision);
          const assignmentRevision=standardOwnerLocal?assignment():undefined;
          if(standardOwnerLocal&&assignmentRevision===undefined)return;
          const epoch=item.tool.admissionEpoch?.();
          if(item.tool.admissionEpoch&&epoch===undefined)return;
          if(!item.tool.modelRouteSupported(route)||!await item.tool.eligible({
            actorId:actor.actorId,workspaceId:session.workspaceId,profileId:session.profileId,
            releaseVersion:native.selection.releaseVersion,selectionRevision:native.selectionRevision,
            ...(assignmentRevision===undefined?{}:{stillToolCurrent:()=>assignment()===assignmentRevision}),
          })||item.tool.admissionEpoch?.()!==epoch||(standardOwnerLocal&&assignment()!==assignmentRevision))return;
          return {...item,epoch,assignmentRevision};
        }catch{return;}
      }));
      return await native.stillAuthorized()?eligible.filter((item):item is NonNullable<typeof item>=>!!item):[];
    }
    function policyWithChat(base:string,eligible:Awaited<ReturnType<typeof eligibleChatTools>>){
      const dynamic=eligible.filter(item=>item.tool.admissionEpoch||item.assignmentRevision!==undefined).map(item=>
        item.assignmentRevision===undefined?[item.ref.capabilityId,item.epoch]:[item.ref.capabilityId,item.epoch,item.assignmentRevision]);
      return dynamic.length?base+'.'+createHash('sha256').update(JSON.stringify(dynamic)).digest('hex'):base;
    }
    const discoveryHelpers=['search_tools','load_tool'] as const;
    const installedDiscovery=(installedMastra as {governedToolSearchTools?:readonly string[]}).governedToolSearchTools?.join(',')===discoveryHelpers.join(',');
    function discoveryAdmissionStamp(session:SessionBinding,route:ExtensionRoute,refs:readonly {capabilityId:string;capabilityRevision:string}[]){
      if(!installedDiscovery||!standardOwnerLocal||!options.assignedDiscoveryHelperRevision||closed||session.activationRootId||
         !availableProfile(session.profileId)||options.extensions?.extensionAgentTurns?.active()||
         route.routeId!=='mastra-api:zai-coding-plan'||route.providerId!=='zai-coding-plan'||route.modelId!=='glm-5.3-flash')return;
      const candidates=refs.filter(ref=>extensionChatTools.some(item=>item.ref.capabilityId===ref.capabilityId&&
        item.ref.capabilityRevision===ref.capabilityRevision)).map(ref=>({id:ref.capabilityId,revision:ref.capabilityRevision}));
      if(!candidates.length)return;
      const grants=discoveryHelpers.map(helper=>options.assignedDiscoveryHelperRevision!(session.profileId,helper,
        native.selection.releaseVersion,native.selectionRevision));
      if(grants.some(value=>value===undefined||!Number.isSafeInteger(value)||value<0))return;
      return {candidates,grants};
    }
    function discoveryBoundPolicy(base:string,stamp:ReturnType<typeof discoveryAdmissionStamp>){
      return stamp?'discovery.'+createHash('sha256').update(JSON.stringify([base,stamp])).digest('hex'):base;
    }
    function skillAdmissionStamp(session:SessionBinding,route:ExtensionRoute){
      if(!standardOwnerLocal||!localSkills||!options.assignedSkillHelperRevision||closed||
         session.activationRootId||!agents.some(agent=>agent.id===session.profileId)||
         !availableProfile(session.profileId)||options.extensions?.extensionAgentTurns?.active()||
         route.routeId!=='mastra-api:zai-coding-plan'||route.providerId!=='zai-coding-plan'||route.modelId!=='glm-5.3-flash')return;
      const revision=localSkills.revision();
      if(!localSkills.snapshot(session.profileId).length)return;
      const grants=skillHelperNames.map(name=>options.assignedSkillHelperRevision!(session.profileId,name,
        native.selection.releaseVersion,native.selectionRevision));
      if(grants.some(value=>value===undefined||!Number.isSafeInteger(value)||value<0))return;
      return {revision,grants};
    }
    function skillBoundPolicy(base:string,stamp:ReturnType<typeof skillAdmissionStamp>){
      return stamp?base+'.'+createHash('sha256').update(JSON.stringify(['skill',stamp])).digest('hex'):base;
    }
    async function ownerRoute(revision:number,selectionId?:string){
      if(selectionId?.startsWith('file-pdf.'))selectionId=selectionId.slice('file-pdf.'.length);
      else if(selectionId?.startsWith('file-png.'))selectionId=selectionId.slice('file-png.'.length);
      else if(selectionId?.startsWith('file.')) selectionId=selectionId.slice(5);
      if(selectionId?.startsWith('wm.'))selectionId=parseWorkingMemorySelection(selectionId).base;
      const effective=await resolveOfflineSettings(revision,selectionId);
      if(!effective) return;
      const adapter=adapters.get(effective.routeId);
      if(ownerConfig?(!adapter||(adapter.normalizeEndpoint?!effective.endpoint:!adapter.models.some(model=>model.id===effective.selection.modelId))):effective.routeId!==switchRouteId) return;
      const route={routeId:effective.routeId,connectionRevision:effective.connectionRevision,credentialRef:effective.credentialRef,
        providerConnectionId:effective.selection.connectionId,providerId:adapter?.providerId??OFFLINE_MODEL_PROVIDER,
        modelId:effective.selection.modelId};
      return {effective,route,adapter};
    }
    function readPlanChoice(revision:number){
      try{return liveSelection?.resolve(planScope,revision);}
      catch{return undefined;}
    }
    const attachmentSelection=(selectionId?:string):FileAttachmentMedia|undefined=>
      selectionId?.startsWith('file-pdf.')?'pdf':selectionId?.startsWith('file-png.')?'png':selectionId?.startsWith('file.')?'text':undefined;
    const selectedFileId=(session:{id:string},kind:FileAttachmentMedia='text')=>
      (kind==='pdf'?'file-pdf.switch.':kind==='png'?'file-png.switch.':'file.switch.')+session.id;
    const exactAttachmentRoute=(configured:NonNullable<Awaited<ReturnType<typeof ownerRoute>>>,kind:FileAttachmentMedia='text')=>{
      const pin=kind==='pdf'?exactPdfRoute:exactFileRoute;
      return configured.route.routeId===pin.routeId&&configured.route.providerId===pin.providerId&&
        configured.route.modelId===pin.modelId&&!!configured.route.credentialRef&&!!configured.adapter&&
        configured.adapter.authorization!=='sign-in'&&
        (kind==='pdf'?configured.effective.endpoint===undefined:
          (configured.effective.endpoint===undefined||configured.effective.endpoint===pin.endpoint));
    };
    // Memory-only owner confirmation: one outstanding PDF intent; no durable grant.
    let pdfConfirmation:{id:string;sessionId:string;connectionId:string;revision:number;requestId?:string}|undefined;
    const noteLane=(installedMastra as {strictSharedWorkingMemoryEgress?:unknown}).strictSharedWorkingMemoryEgress===strictWorkingMemoryMarker;
    function currentContextScope(session:SessionBinding){
      if(!standardOwnerLocal||closed||
        !visibleSession(session.id)||session.activationRootId||session.workspaceId!==owner.workspace.id||
        !agents.some(agent=>agent.id===session.profileId)||!availableProfile(session.profileId))return;
      try{
        const current=requireSession(session.id),responder=owner.readResponder(session.id);
        const selection=owner.readSession(session.id).defaultSelectionId;
        if(current.threadId!==session.threadId||current.workspaceId!==session.workspaceId||
           responder.profileId!==session.profileId||responder.revision!==session.responderRevision||
           (selection!==null&&selection!==undefined&&selection!=='switch.'+session.id))return;
        return {workspaceId:session.workspaceId,ownerId:actor.actorId,conversationId:session.id};
      }catch{return;}
    }
    const currentAttachmentScope=(session:SessionBinding,kind:FileAttachmentMedia='text')=>(kind==='pdf'?
      options.pdfAttachmentStore&&pdfAttachmentValidation():kind==='png'?options.pngAttachmentStore&&installedPngAttachmentRoute():
      options.fileAttachmentStore&&installedExactFileRoute())?currentContextScope(session):undefined;
    const currentFileRefs=(kind:FileAttachmentMedia,scope:NonNullable<ReturnType<typeof currentContextScope>>,
      refs:readonly AgentTurnFileRef[],current:()=>boolean)=>kind==='pdf'?
        !!options.pdfAttachmentStore&&sameCurrentPdf(options.pdfAttachmentStore,scope,refs,current):kind==='png'?
        !!options.pngAttachmentStore&&sameCurrentPng(options.pngAttachmentStore,scope,refs,current):
        !!options.fileAttachmentStore&&sameCurrentFiles(options.fileAttachmentStore,scope,refs,current);
    async function noteChoice(session:SessionBinding,configured:NonNullable<Awaited<ReturnType<typeof ownerRoute>>>){
      const scope=currentContextScope(session),fence=owner.settings.currentWriteFence();
      if(!noteLane||!scope||!fence||!exactAttachmentRoute(configured)||!await native.stillAuthorized())return;
      const stillCurrent=()=>!!currentContextScope(session)&&owner.settings.currentWriteFence()===fence;
      const domain=await dedicated.store.getStore('memory');
      if(!(domain instanceof MemoryLibSQL)||!stillCurrent())return;
      const binding={...scope,agentId:session.profileId};
      const controller=createOwnerWorkingMemoryController(domain,binding,{stillCurrent});
      const view=await controller.inspect();
      if(!view.enabled||!view.hasStoredText||!stillCurrent()||!await native.stillAuthorized())return;
      const {route,effective}=configured;
      const ticket=workingMemoryTicket([actor.actorId,session.workspaceId,session.id,session.threadId,session.profileId,
        session.responderRevision!,native.selection.releaseVersion,native.selectionRevision,view.revision,
        effective.settingsRevision,route.providerConnectionId,route.connectionRevision,route.credentialRef,route.routeId,route.providerId,route.modelId]);
      return {ticket,revision:view.revision,controller,stillCurrent,...ownerWorkingMemoryBinding(binding)};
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
      const narrowed=!!attachmentSelection(input.choice.selectionId)||input.choice.selectionId.startsWith('wm.');
      const permittedTools=narrowed?[]:[...baseTools,...(await eligibleChatTools(input.session,appliedRoute)).map(item=>item.ref)];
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
        const fileChoice=attachmentSelection(selectionId);
        if(fileChoice&&(selectionId!==selectedFileId(session,fileChoice)||!currentAttachmentScope(session,fileChoice)||!exactAttachmentRoute(configured,fileChoice)))return;
        const note=selectionId?.startsWith('wm.')===true;
        if(note){
          const parsed=parseWorkingMemorySelection(selectionId);
          if(parsed.base!=='switch.'+session.id||!parsed.ticket||await noteChoice(session,configured).then(x=>x?.ticket)!==parsed.ticket)return;
        }
        const narrow=fileChoice||note;
        const eligible=narrow?[]:await eligibleChatTools(session,appliedRoute);
        const refs=eligible.map(item=>item.ref);
        const permittedTools=narrow?[]:[...baseTools,...refs];
        const requestedTools=narrow?[]:[...effective.selection.tools,...refs];
        const profileSettings=shared?await participantInstructions(session.profileId).view():undefined;
        const basePolicyRevision=shared?'1.'+session.responderRevision+'.'+profileSettings!.revision:'1';
        return {selectionId:fileChoice?selectedFileId(session,fileChoice):note?selectionId!:selectionId?.startsWith('once.')?selectionId:'switch.'+session.id,settingsRevision:String(effective.settingsRevision),
          policyRevision:skillBoundPolicy(discoveryBoundPolicy(policyWithChat(basePolicyRevision,eligible),
            !narrow&&requestedTools.length>0&&effective.endpoint===undefined?discoveryAdmissionStamp(session,appliedRoute,requestedTools):undefined),
            !narrow&&requestedTools.length===0&&effective.endpoint===undefined?skillAdmissionStamp(session,appliedRoute):undefined),basePolicyRevision,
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
      async admitFiles(requester,session,choice,refs){
        const kind=attachmentSelection(choice.selectionId);
        if(!kind||requester.actorId!==actor.actorId||choice.selectionId!==selectedFileId(session,kind)||!await native.stillAuthorized())return false;
        const scope=currentAttachmentScope(session,kind);
        return !!scope&&currentFileRefs(kind,scope,refs,()=>!!currentAttachmentScope(session,kind));
      },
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
                latest.route.connectionRevision===configured.route.connectionRevision&&latest.route.modelId===configured.route.modelId&&
                latest.route.providerId===configured.route.providerId&&latest.route.providerConnectionId===configured.route.providerConnectionId;
            };
            const authorizesPlanRequest=async()=>{
              if(closed||!await native.stillAuthorized()||!await connectionCurrent())return false;
              const active=authorizedSession(actor,session.threadId);
              return !!active&&active.id===session.id&&active.workspaceId===session.workspaceId&&
                active.profileId===session.profileId&&active.responderRevision===session.responderRevision&&
                active.activationRootId===session.activationRootId&&visibleSession(active.id)&&
                (!shared||!owner.readChatMetadata(active.id).archived)&&!closed;
            };
            const fileRefs=binding.fileRefs,fileStore=options.fileAttachmentStore,pngStore=options.pngAttachmentStore;
            const kind=attachmentSelection(binding.selectionId),pdfStore=options.pdfAttachmentStore,settingsFence=owner.settings.currentWriteFence();
            const fileScope=fileRefs&&kind?currentAttachmentScope(session,kind):undefined;
            const syncFileCurrent=()=>!!settingsFence&&owner.settings.currentWriteFence()===settingsFence&&!!currentAttachmentScope(session,kind);
            if(fileRefs&&(!kind||!fileScope||!exactAttachmentRoute(configured,kind)||binding.allowedTools.length!==0||
               !syncFileCurrent()||!currentFileRefs(kind,fileScope,fileRefs,syncFileCurrent)||!await authorizesPlanRequest()))return;
            const selectedFileContext=fileRefs&&fileScope&&kind?{
              refs:fileRefs,workspaceId:fileScope.workspaceId,providerConnectionId:binding.providerConnectionId,
              ...(kind==='pdf'?{mediaType:'application/pdf' as const}:kind==='png'?{mediaType:'image/png' as const}:{}),
              admit(scope:import('@victframework/mastra').GovernedFileContextScope,refs:readonly AgentTurnFileRef[]){
                if(scope.actorId!==actor.actorId||scope.workspaceId!==session.workspaceId||scope.threadId!==session.threadId||
                   scope.providerConnectionId!==binding.providerConnectionId||scope.providerId!==binding.providerId||scope.modelId!==binding.modelId||
                   !sameFileRefs(fileRefs,refs)||!syncFileCurrent())return;
                const stillCurrent=()=>syncFileCurrent()&&currentFileRefs(kind,fileScope,fileRefs,syncFileCurrent);
                const permissions=(ref:AgentTurnFileRef)=>fileRefs.some(row=>row.fileId===ref.fileId&&row.revision===ref.revision)&&stillCurrent();
                const authorized=async()=>{
                  if(!stillCurrent()||!await authorizesPlanRequest())return false;
                  const turn=await service.getTurn(actor,scope.turnId);
                  return turn.status==='running'&&turn.threadId===session.threadId&&
                    turn.admission?.selectionId===binding.selectionId&&turn.admission.settingsRevision===binding.settingsRevision&&
                    turn.admission.policyRevision===binding.policyRevision&&turn.admission.activationVersion===binding.activationVersion&&
                    turn.admission.applicationReleaseVersion===binding.applicationReleaseVersion&&
                    turn.admission.releaseSelectionRevision===binding.releaseSelectionRevision&&
                    turn.admission.providerConnectionId===binding.providerConnectionId&&
                    !!turn.admission.fileRefs&&sameFileRefs(fileRefs,turn.admission.fileRefs)&&stillCurrent();
                };
                return {stillCurrent,permits:permissions,async read(ref:AgentTurnFileRef,_scope:typeof scope,signal:AbortSignal){
                  if(signal.aborted||!permissions(ref)||!await authorized())return;
                  const body=kind==='pdf'&&pdfStore?await readCurrentPdf(pdfStore,fileScope,ref,signal,stillCurrent):
                    kind==='png'&&pngStore?await readCurrentPng(pngStore,fileScope,ref,signal,stillCurrent):
                    kind==='text'&&fileStore?await readCurrentAttachment(fileStore,fileScope,ref,signal,stillCurrent):undefined;
                  if(!body||signal.aborted||!await authorized())return;
                  return body;
                }};
              },
            }:undefined;
            const noteSelector=parseWorkingMemorySelection(binding.selectionId).ticket;
            const pinnedNote=noteSelector?await noteChoice(session,configured):undefined;
            if(noteSelector&&(!pinnedNote||pinnedNote.ticket!==noteSelector||fileRefs||binding.allowedTools.length!==0))return;
            const notePolicy=pinnedNote?{
              requiredForModelEgress:true as const,
              async admit(scope:import('@victframework/mastra').SharedWorkingMemoryScope){
                if(scope.actorId!==actor.actorId||scope.threadId!==session.threadId||scope.participantId!==session.profileId||
                   scope.activationVersion!==binding.activationVersion||scope.agentProfileVersion!==binding.agentProfileVersion||
                   scope.providerId!==binding.providerId||scope.modelId!==binding.modelId)return;
                const readCurrentRevision=async()=>{
                  if(!pinnedNote.stillCurrent()||!await authorizesPlanRequest())return;
                  const turn=await service.getTurn(actor,scope.turnId);
                  if(turn.status!=='running'||turn.threadId!==session.threadId||turn.admission?.selectionId!==binding.selectionId||
                    turn.admission.settingsRevision!==binding.settingsRevision||turn.admission.policyRevision!==binding.policyRevision||
                    turn.admission.activationVersion!==binding.activationVersion||
                    turn.admission.releaseSelectionRevision!==binding.releaseSelectionRevision||
                    turn.admission.providerConnectionId!==binding.providerConnectionId)return;
                  const current=await pinnedNote.controller.inspect();
                  if(current.enabled&&current.hasStoredText&&pinnedNote.stillCurrent()&&await authorizesPlanRequest())return current.revision;
                };
                if(await readCurrentRevision()!==pinnedNote.revision)return;
                return {scope,approvedForModelEgress:true as const,memoryRevision:pinnedNote.revision,
                  nativeThreadId:pinnedNote.threadId,nativeResourceId:pinnedNote.resourceId,readCurrentRevision};
              },
            }:undefined;
            let model:unknown;
            try{model=selectedFileContext?(kind==='pdf'?createExactPdfAttachmentModel(credential):createExactFileAttachmentModel(credential)):notePolicy?
              new ModelRouterLanguageModel({providerId:exactFileRoute.providerId,modelId:exactFileRoute.modelId,apiKey:credential}):
              await adapter.prepare(binding.modelId,credential,modelPin,configured.effective.endpoint,
              adapter.authorization==='sign-in'?authorizesPlanRequest:undefined);}
            catch{return; /* Do not expose a provider credential or upstream error. */}
            if(!model||typeof model!=='object'||!('provider' in model)||model.provider!==binding.providerId||
              !('modelId' in model)||model.modelId!==binding.modelId||!await connectionCurrent())return;
            const custom=management?.read(session.profileId);
            if(session.activationRootId&&(custom?.status!=='active'||!profileUses.has(session.profileId)))return;
            const displayPort=portFor(binding);
            const display=resolveProviderCapabilities(configured.route.routeId,binding.modelId,'enabled',configured.effective.endpoint).thinkingDisplay;
            const expectedPort=display?.format==='summary'?planSummary:nativeThinkingPort;
            const backed=!!display&&displayPort===expectedPort&&!(display.availability==='tool-free'&&binding.allowedTools.length);
            // Preserve only the already-qualified isolated historical routes; this does
            // not turn a same-name model or a custom endpoint into an admitted source.
            const legacySummary=!adapter.describeModel&&adapter.authorization==='sign-in'&&
              adapter.routeId===PLAN_SIGN_IN_ROUTE&&displayPort===planSummary;
            const legacyDevelopment=glmReview&&adapter.routeId==='mastra-api:zai-coding-plan'&&
              binding.providerId==='zai-coding-plan'&&binding.modelId==='glm-5.3-flash'&&
              displayPort===nativeThinkingPort&&!binding.allowedTools.length;
            const displayBinding=configured.effective.endpoint===undefined&&
              (backed||legacySummary||legacyDevelopment)?displayPort?.binding:undefined;
            const discovered=!selectedFileContext&&!notePolicy&&configured.effective.endpoint===undefined?
              discoveryAdmissionStamp(session,configured.route,binding.allowedTools):undefined;
            const governedToolSearch:import('@victframework/mastra').GovernedToolSearchPolicy|undefined=discovered?{
              workspaceId:session.workspaceId,candidates:discovered.candidates,
              async admit(scope){
                if(scope.actorId!==actor.actorId||scope.workspaceId!==session.workspaceId||scope.threadId!==session.threadId||
                  scope.activationVersion!==binding.activationVersion||scope.agentProfileVersion!==binding.agentProfileVersion)return;
                const stillCurrent=async()=>{
                  if(!await authorizesPlanRequest())return false;
                  const live=await readSelection(actor,session,binding.selectionId);
                  if(live?.policyRevision!==binding.policyRevision||live.settingsRevision!==binding.settingsRevision)return false;
                  const turn=await service.getTurn(actor,scope.turnId);
                  return turn.status==='running'&&turn.threadId===session.threadId&&
                    !!turn.admission&&Object.entries(binding).every(([key,value])=>
                      JSON.stringify((turn.admission as unknown as Record<string,unknown>)[key])===JSON.stringify(value));
                };
                if(!await stillCurrent())return;
                return {scope,stillCurrent,
                  allowsHelper(helper){return options.assignedDiscoveryHelperRevision?.(session.profileId,helper,
                    native.selection.releaseVersion,native.selectionRevision)===discovered.grants[discoveryHelpers.indexOf(helper)];},
                  async allowsCapability(ref){
                    const eligible=await eligibleChatTools(session,configured.route);
                    return eligible.some(item=>item.ref.capabilityId===ref.id&&item.ref.capabilityRevision===ref.revision)&&await stillCurrent();
                  },
                };
              },
            }:undefined;
            const capturedSkills=!selectedFileContext&&!notePolicy&&!binding.allowedTools.length&&configured.effective.endpoint===undefined
              ?skillAdmissionStamp(session,configured.route):undefined;
            const governedSkills=capturedSkills&&localSkills?{
              workspaceId:localSkills.workspaceId,
              async admit(scope:import('@victframework/mastra').GovernedSkillScope){
                if(scope.actorId!==actor.actorId||scope.workspaceId!==session.workspaceId||scope.threadId!==session.threadId||
                  scope.activationVersion!==binding.activationVersion||scope.agentProfileVersion!==binding.agentProfileVersion)return;
                const stillCurrent=async()=>{
                  if(!await authorizesPlanRequest())return false;
                  const stamp=skillAdmissionStamp(session,configured.route);
                  if(JSON.stringify(stamp)!==JSON.stringify(capturedSkills))return false;
                  const turn=await service.getTurn(actor,scope.turnId);
                  return turn.status==='running'&&turn.threadId===session.threadId&&
                    !!turn.admission&&Object.entries(binding).every(([k,v])=>
                      JSON.stringify((turn.admission as unknown as Record<string,unknown>)[k])===JSON.stringify(v));
                };
                return await skillPolicyForTurn(localSkills,{scope,profileId:session.profileId,stillCurrent,
                  allowsHelper(helper){return options.assignedSkillHelperRevision?.(session.profileId,helper,
                    native.selection.releaseVersion,native.selectionRevision)===capturedSkills.grants[skillHelperNames.indexOf(helper)];}
                }).admit(scope);
              },
            }:undefined;
            return observeExecution(prepareMastraTurnExecutor({stores,activation:derived,hub,capabilityBridge,allowedTools:binding.allowedTools,
              ...(!selectedFileContext&&!notePolicy&&displayBinding?{providerSummary:{...displayBinding,hub:{
                register:scope=>displaySettingsCurrent(binding)?displayBinding.hub.register(scope):undefined,
              }}}:{}),
              agentConfig:{store:dedicated.store,threadCoordinator,tracing:{sampling:{type:'never'}},
                ...(selectedFileContext?{selectedFileContext}:{}),
                ...(governedSkills?{governedSkills}:{}),
                ...(governedToolSearch?{governedToolSearch}:{}),
                ...(shared?{sharedConversation:{
                  participantId:session.profileId,
                  ...(notePolicy?{workingMemory:notePolicy}:{}),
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
      async resolveBriefModel(subject:Readonly<{actorId:string;workspaceId:string;authorizes:()=>Promise<boolean>;chatModel?:NativeChatModelAdmission}>){
        if(closed||!ownerConfig||!options.extensions?.briefModelRouteSupported||typeof subject.authorizes!=='function'||
          subject.actorId!==actor.actorId||!selectedSessions.some(entry=>entry.workspaceId===subject.workspaceId)||
          !await native.stillAuthorized()||!await subject.authorizes())return;
        const chatModel=subject.chatModel;
        const revision=chatModel?.settingsRevision??(await owner.settings.view()).revision;
        const configured=await ownerRoute(revision,chatModel?.selectionId);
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
          if(closed||!await native.stillAuthorized()||!await subject.authorizes())throw Error('TORI_BRIEF_MODEL_UNAVAILABLE');
          const latest=await ownerRoute(revision,chatModel?.selectionId);
          if(!latest||latest.effective.endpoint!==effective.endpoint||latest.route.credentialRef!==route.credentialRef||
            latest.route.routeId!==route.routeId||latest.route.connectionRevision!==route.connectionRevision||
            latest.route.providerId!==route.providerId||latest.route.modelId!==route.modelId||
            latest.route.providerConnectionId!==route.providerConnectionId||
            !await subject.authorizes()||closed||owner.readSettingsRevision()!==revision)
            throw Error('TORI_BRIEF_MODEL_UNAVAILABLE');
        }
        try{
          const credential=await product.credentials.get(route.credentialRef);
          if(credential===undefined)return;
          const model=await adapter.prepare(route.modelId,credential,modelPin,effective.endpoint,
            adapter.authorization==='sign-in'?async()=>{
              await assertCurrent();
              return true;
            }:undefined);
          if(!model||typeof model!=='object'||!('provider' in model)||model.provider!==route.providerId||
             !('modelId' in model)||model.modelId!==route.modelId)return;
          await assertCurrent();
          // Decorate only the nested, tool-free chat model. The installed
          // router owns a non-configurable doStream and private class fields;
          // leave it intact and invoke its methods on the original instance.
          let boundModel=model;
          if(chatModel){
            if(!('doStream' in model)||typeof model.doStream!=='function'||
              !('doGenerate' in model)||typeof model.doGenerate!=='function')return;
            const {doStream,doGenerate}=model;
            const guard=(invoke:Function)=>async (...args:unknown[])=>{
              await assertCurrent();
              return Reflect.apply(invoke,model,args);
            };
            boundModel={
              provider:model.provider,modelId:model.modelId,
              specificationVersion:Reflect.get(model,'specificationVersion'),
              supportedUrls:Reflect.get(model,'supportedUrls'),
              doStream:guard(doStream),doGenerate:guard(doGenerate),
            } as typeof model;
          }
          const modelFactory:NativeModelFactory=async(pin)=>{
            if(pin.provider!==modelPin.provider||pin.routerModel!==modelPin.routerModel||pin.revision!==modelPin.revision||
               pin.providerCredentialVar!==undefined)throw Error('TORI_BRIEF_MODEL_UNAVAILABLE');
            await assertCurrent();
            return boundModel as Awaited<ReturnType<NativeModelFactory>>;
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
    const runtime = Object.freeze({
      ...(extensionNative?{extensionNative}:{}),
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

      get agents(){return selectableAgents();}, hub,installedConversation:native.installedConversation,modelSelection,skillCatalog,
      helperCatalogBinding(){
        if(!standardOwnerLocal||closed||!native.selection.releaseVersion||!Number.isSafeInteger(native.selectionRevision)||native.selectionRevision<1)return;
        return {releaseVersion:native.selection.releaseVersion,occurrence:native.selectionRevision,
          stillAuthorized:async()=>!closed&&await native.stillAuthorized()};
      },
      async workingMemoryChoice(sessionId:string){
        try{
          const session=authorizedSession(actor,requireSession(sessionId).threadId);
          if(!session||session.id!==sessionId||!currentContextScope(session))return;
          const configured=await ownerRoute((await owner.settings.view()).revision,'switch.'+session.id);
          const choice=configured&&await noteChoice(session,configured);
          if(choice)return {sessionId,ticket:choice.ticket,label:workingMemoryModelLabel};
        }catch{return;}
      },
      async fileAttachmentChoice(sessionId:string){
        try {
          const session=authorizedSession(actor,requireSession(sessionId).threadId);
          if(!session||session.id!==sessionId||!currentAttachmentScope(session)||!await native.stillAuthorized())return;
          const revision=(await owner.settings.view()).revision;
          const configured=await ownerRoute(revision,selectedFileId(session));
          if(!configured||!exactAttachmentRoute(configured)||!currentAttachmentScope(session))return;
          return {sessionId,mode:'file-only' as const,connectionId:configured.route.providerConnectionId,
            modelId:exactFileRoute.modelId,settingsRevision:revision,label:'GLM-5.3 Flash via Z.AI Coding Plan',
            ...(currentAttachmentScope(session,'png')?{pngAvailable:true as const}:{})};
        }catch{return;}
      },
      async pdfAttachmentChoice(sessionId:string){
        try{
          const session=authorizedSession(actor,requireSession(sessionId).threadId);
          if(!session||session.id!==sessionId||!currentAttachmentScope(session,'pdf')||!await native.stillAuthorized())return;
          const revision=(await owner.settings.view()).revision;
          const configured=await ownerRoute(revision,selectedFileId(session,'pdf'));
          if(!configured||!exactAttachmentRoute(configured,'pdf')||!currentAttachmentScope(session,'pdf'))return;
          const connectionId=configured.route.providerConnectionId;
          if(!pdfConfirmation||pdfConfirmation.requestId||pdfConfirmation.sessionId!==sessionId||
             pdfConfirmation.connectionId!==connectionId||pdfConfirmation.revision!==revision){
            pdfConfirmation={id:randomUUID(),sessionId,connectionId,revision};
          }
          return {sessionId,mode:'document-only' as const,connectionId,confirmationId:pdfConfirmation.id,
            modelId:exactPdfRoute.modelId,settingsRevision:revision,label:'GPT-4.1 mini via OpenAI API'};
        }catch{return;}
      },
      bindRecordedFilePath(sessionId:string){
        if(!standardOwnerLocal||closed||!visibleSession(sessionId))return;
        try{
          const original=requireSession(sessionId);
          if(original.workspaceId!==owner.workspace.id)return;
          return ()=>{
            try{
              const now=requireSession(sessionId);
              return !closed&&visibleSession(sessionId)&&now.workspaceId===original.workspaceId&&now.threadId===original.threadId;
            }catch{return false;}
          };
        }catch{return;}
      },
      async authorizeRecordedFileRevision(sessionId:string,turnId:string,ref:AgentTurnFileRef,kind:FileAttachmentMedia='text'){
        if(!standardOwnerLocal||closed||!visibleSession(sessionId))return false;
        try{
          const session=requireSession(sessionId);
          if(session.workspaceId!==owner.workspace.id||!await native.stillAuthorized())return false;
          const result=await service.getTurn(actor,turnId);
          if(result.actorId!==actor.actorId||result.status!=='completed'||recordedAttachmentKind(result)!==kind||
             !result.admission?.fileRefs?.some(item=>item.fileId===ref.fileId&&item.revision===ref.revision))return false;
          if(versions){
            const origin=conversationIdForThreadId(result.threadId),selected=conversationIdForThreadId(session.threadId);
            if(!origin||!selected||paths?.sessionFor(origin)!==sessionId)return false;
            if(!(await versions.read(selected)).some(row=>row.role==='user'&&row.turnId===turnId&&row.sourceConversationId===origin))return false;
          }else if(result.threadId!==session.threadId)return false;
          return await native.stillAuthorized()&&!closed&&visibleSession(sessionId)&&requireSession(sessionId).threadId===session.threadId;
        }catch{return false;}
      },
      conversationFileScope(sessionId:string){
        if(!standardOwnerLocal||closed||!visibleSession(sessionId))return;
        try{
          const session=requireSession(sessionId);
          if(session.workspaceId!==owner.workspace.id)return;
          return {ownerId:actor.actorId,workspaceId:session.workspaceId,conversationId:session.id};
        }catch{return;}
      },
      conversationWorkingMemoryScope(sessionId:string){
        if(!standardOwnerLocal||closed||!visibleSession(sessionId))return;
        try{
          const session=requireSession(sessionId),responder=owner.readResponder(sessionId);
          const agentId=responder.profileId;
          if(session.workspaceId!==owner.workspace.id||!agents.some(agent=>agent.id===agentId)||!availableProfile(agentId))return;
          const scope={ownerId:actor.actorId,workspaceId:session.workspaceId,conversationId:session.id,agentId};
          const stillCurrent=()=>{
            if(closed||!visibleSession(sessionId)||!availableProfile(agentId))return false;
            try{
              const latest=requireSession(sessionId),active=owner.readResponder(sessionId);
              return latest.workspaceId===scope.workspaceId&&active.profileId===agentId&&active.revision===responder.revision;
            }catch{return false;}
          };
          return {scope,stillCurrent,domain:()=>dedicated.store.getStore('memory')};
        }catch{return;}
      },
      ...(switchProof?.ownerConfig?{
        providerConnections:createProviderConnectionsPort(owner.settings,{
          consentRouteIds:ownerConfig!.adapters.filter(adapter=>adapter.authorization==='sign-in').map(adapter=>adapter.routeId),
          resolveCapabilities:(connection,modelId)=>resolveProviderCapabilities(
            connection.routeId,modelId,connection.enabled?'enabled':'disabled',connection.endpoint),
        }),
        async oneMessageModels(){
          const state=await owner.settings.view();
          const models=eligibleOneMessageModels(state).map(({id,title})=>({id,title}));
          const saved=state.defaultSelection,selected=saved&&onceId(saved.connectionId,saved.modelId);
          return {revision:state.revision,models,selectedModelId:selected&&models.some(({id})=>id===selected)?selected:null};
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
      ...((retainOwnerDisplay)&&versions?{
        orderedTrace:orderedTrace&&{...orderedTrace,
          live:(turn:Parameters<typeof orderedTrace.live>[0]&{admission?:{settingsRevision:string}})=>
            displaySettingsCurrent(turn.admission)?orderedTrace.live(turn):undefined},
        settleThinking(sessionId:string,turn:import('@victframework/runtime').AgentTurnRecord){
          const physicalPath=conversationIdForThreadId(turn.threadId);
          const retained=turn.admission?portFor(turn.admission)?.takeSettled(turn):undefined;
          const captured=orderedTrace?.take(turn,turn.status==='completed');
          if(!physicalPath)return Promise.resolve();
          return track(settleReplyScopedThinking({sessionId,turnId:turn.turnId,completed:turn.status==='completed',
            readAuthority:()=>displaySettingsCurrent(turn.admission)?resolveThinkingAuthority(turn):undefined,...(retained?{retained}:{}),...(captured?{captured}:{}),
            readReplies:()=>settledTranscript(sessionId,physicalPath),
            save:(reply,value)=>owner.saveThinking(sessionId,reply,value)}));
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
      async start(sessionId:string,text:string,request?:{idempotencyKey:string;expectedSettingsRevision?:string;selectionId?:string;versionSend?:symbol;fileSend?:ConversationFileSend;workingMemoryTicket?:string;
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
        const fileSend=request?.fileSend,noteTicket=request?.workingMemoryTicket;
        let selectedNoteSettings:number|undefined;
        if(noteTicket!==undefined){
          if(fileSend||request?.selectionId!==undefined||request?.versionSend!==undefined)throw Error('TORI_WORKING_MEMORY_UNAVAILABLE');
          const active=authorizedSession(actor,session.threadId);
          const revision=(await owner.settings.view()).revision;
          const configured=active&&await ownerRoute(revision,'switch.'+active.id);
          const choice=active&&configured&&await noteChoice(active,configured);
          if(choice?.ticket!==noteTicket)throw Error('TORI_WORKING_MEMORY_UNAVAILABLE');
          selectedNoteSettings=revision;
        }
        if(fileSend){
          const active=authorizedSession(actor,session.threadId);
          const consent=fileSend.attachmentConsent;
          const kind=consent.mode==='document-only'?'pdf':consent.mode==='image-only'?'png':'text';
          const pinned=active&&currentAttachmentScope(active,kind)&&await ownerRoute(consent.settingsRevision,selectedFileId(active,kind));
          if(!active||!pinned||!exactAttachmentRoute(pinned,kind)||pinned.route.providerConnectionId!==consent.connectionId||
             pinned.route.modelId!==consent.modelId||request?.selectionId!==undefined||request?.versionSend!==undefined||
             !await native.stillAuthorized())throw Error('TORI_FILE_CONTEXT_UNAVAILABLE');
          if(kind==='pdf'){
            const confirmation=pdfConfirmation,requestId=request?.idempotencyKey;
            if(!requestId||!confirmation||confirmation.requestId||confirmation.id!==consent.confirmationId||
               confirmation.sessionId!==active.id||confirmation.connectionId!==consent.connectionId||
               confirmation.revision!==consent.settingsRevision)throw Error('TORI_FILE_CONTEXT_UNAVAILABLE');
            // Consume before handing control to async native admission, including on refusal.
            confirmation.requestId=requestId;
          }

        }
        const selectionId=fileSend?selectedFileId(session,fileSend.attachmentConsent.mode==='document-only'?'pdf':fileSend.attachmentConsent.mode==='image-only'?'png':'text'):noteTicket?workingMemorySelection('switch.'+session.id,false,noteTicket):shared?owner.readSession(session.id).defaultSelectionId??undefined:request?.selectionId;
        const settingsRevision=fileSend?String(fileSend.attachmentConsent.settingsRevision):selectedNoteSettings!==undefined?String(selectedNoteSettings):shared?String((await owner.settings.view()).revision):request?.expectedSettingsRevision;
        return await track(service.startTurn(actor,{threadId:session.threadId,input:text,idempotencyKey:request?.idempotencyKey??randomUUID(),
          ...(selectionId?{selectionId}:{}),
          ...(fileSend?{fileRefs:fileSend.attachments}:{}),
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
        if(shared)return track(settledTranscript(sessionId,undefined,true));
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
