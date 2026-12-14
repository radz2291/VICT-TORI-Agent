import { createHash,randomBytes,randomUUID } from 'node:crypto';
import { closeSync,fsyncSync,lstatSync,openSync,readFileSync,realpathSync,renameSync,rmSync,writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { rm } from 'node:fs/promises';
import { join,resolve } from 'node:path';
import { authenticatedActorContext } from '@victframework/runtime';
import { OwnerConversationDeleteCommand,type OwnerConversationDeleteTreeTarget,type OwnerConversationDeleteTransaction } from '@victframework/control';
import { DatabaseSync } from 'node:sqlite';
import { openDatabase } from '@victframework/store-sqlite';
import { createDeterministicOfflineModel,getMastraZaiCodingPlanReasoning,OFFLINE_MODEL_ID,OFFLINE_MODEL_PROVIDER } from '@victframework/mastra';
import { createDedicatedDeletionWorkspace,openDedicatedDeletionHost,verifyDedicatedBranchTreeReview,type DedicatedDeletionStartupPermit } from './dedicated-deletion-startup.ts';
import { openOwnerConfiguredNativeConversation,type NativeWorkspaceExtensions } from './native-fixture.ts';
import { createWorkspacePorts } from './workspace-projection.ts';
import type {Stage02Port} from '../browser/stage02-port.ts';
import { Stage02Error } from './stage02-http.ts';
import { startLocalWorkspaceServer } from './local-http.ts';
import { createMastraApiCatalogAdapters } from './mastra-api-catalog.ts';
import { createOwnerProviderSetup } from './owner-provider-setup.ts';
import { createEnvironmentPlanSignIn } from './environment-plan-sign-in.ts';
import { bindArchivedDeletePort } from './archived-delete.ts';
import type { ArchivedDeletePort } from '../browser/archived-delete-port.ts';
import type { openStage02Coordinator } from './stage02-preview.ts';
import { hasCumulativeChatData } from './cumulative-archive-data.ts';
import { openWorkspaceStore } from '../workspace/store.ts';
import { createDedicatedBranchTreeCleanup } from './dedicated-branch-tree-cleanup.ts';
import { captureGuardedArchivedBranchTree } from './dedicated-branch-tree-capture.ts';
import { openGuardedBranchTreeNative } from './guarded-branch-tree-native.ts';
import { createTreeDeleteBinding,TREE_DELETE_ACTION,TREE_DELETE_RESOURCE,type ArchivedTreeSelection } from './branch-tree-owner-action.ts';

const ownerId='tori.native.owner';
const actor=authenticatedActorContext({actorId:ownerId,status:'active',roles:[],createdAt:1,scopes:[TREE_DELETE_ACTION]},ownerId);
const unavailable=()=>Error('TORI_DEDICATED_TREE_DELETE_UNAVAILABLE');
const realRoot=(root:string)=>/^tori-guarded-tree-[a-f0-9]{24}$/.test(root.split(/[\\/]/).at(-1)??'')&&
  realpathSync(join(root,'..'))===realpathSync(tmpdir());
const keyName=(mode:ReviewMode)=>mode==='owner-local'?'owner-local-vault.key':'synthetic-tree.key';
const routeMarker='dedicated-review-provider-mode';
export const GENERATED_GUARDED_PROVIDER_ROUTE='offline-tree-review';
type ReviewMode='synthetic'|'glm-development'|'owner-local';
type GuardedStage02=Readonly<{
  extensions:NativeWorkspaceExtensions;
  /** Exact current owner-selected Control occurrence; never a request to make that selection. */
  transition?:Readonly<{fromRelease:string;toRelease:string;selectionRevision:number}>;
}>;
type GuardedStage02Product=Readonly<{
  stage02?:GuardedStage02;
  port:Stage02Port;
  attach(runtime:Awaited<ReturnType<typeof openOwnerConfiguredNativeConversation>>):Promise<void>;
  close():Promise<void>;
}>;
type TreeRuntime=Awaited<ReturnType<typeof openOwnerConfiguredNativeConversation>>;
type BranchReviewHost={
  runtime:TreeRuntime;
  server:Awaited<ReturnType<typeof startLocalWorkspaceServer>>;
  stage04?:Awaited<ReturnType<typeof openStage02Coordinator>>['stage04'];
  close():Promise<void>;
};
export interface CumulativeBranchTreeHost {
  readonly directory:string;
  readonly permit:DedicatedDeletionStartupPermit;
  readonly vaultKey:Uint8Array;
  readonly recoveredCount:number;
  assertSelectionCanChange():void;
  createMount(runExclusive:<T>(work:()=>Promise<T>|T)=>Promise<T>):Readonly<{
    options:Pick<Parameters<typeof openOwnerConfiguredNativeConversation>[0],'dedicatedDeletionStartup'|'guardedTreeDelete'>;
    attach(runtime:TreeRuntime, verifiesSelection:(release:string)=>Promise<boolean>, notify:()=>void):Promise<ArchivedDeletePort>;
    close():void;
  }>;
}
type ReviewOptions=Readonly<{mode:ReviewMode;
  openCumulative?:(archive:CumulativeBranchTreeHost)=>Promise<BranchReviewHost>;readDevelopmentCredential?:()=>Promise<string>;stage02?:GuardedStage02;
  generatedStage02?:Readonly<{
    adapter:Parameters<typeof openOwnerConfiguredNativeConversation>[0]['adapters'][number];
    open(input:{prior:string|undefined;vaultKey:Uint8Array;permit:DedicatedDeletionStartupPermit;freeze():Promise<void>}):Promise<GuardedStage02Product>;
  }>;
}>;
const acceptedName='selected-irreversible-tree-release.json';
const sourceId=()=> 'sha256:'+createHash('sha256').update(readFileSync(new URL('../../declaration/declarations/archived-tree-delete.yaml',import.meta.url))).digest('hex');

export function createDisposableBranchTreeReviewDirectory(mode:ReviewMode='synthetic') {
  if(mode!=='synthetic'&&mode!=='glm-development'&&mode!=='owner-local')throw unavailable();
  const root=createDedicatedDeletionWorkspace(join(realpathSync(tmpdir()),'tori-guarded-tree-'+randomBytes(12).toString('hex')),'branch-tree-review');
  writeFileSync(join(root,keyName(mode)),randomBytes(32),{flag:'wx',mode:0o600});
  writeFileSync(join(root,routeMarker),mode,{flag:'wx',mode:0o600});
  return root;
}

export async function prepareGuardedBranchTreeComposition(assetsDir:string,extensions:NativeWorkspaceExtensions){
  const scratch=createDisposableBranchTreeReviewDirectory();
  try{
    const baseline=await startDisposableBranchTreeReview(scratch,assetsDir);
    await baseline.close();
    let captured=false;
    const copy:NativeWorkspaceExtensions={...extensions,async capturePrepared(candidate){
      await extensions.capturePrepared?.(candidate);
      captured=true;
    }};
    try{
      const unexpected=await startDisposableBranchTreeReview(scratch,assetsDir,{mode:'synthetic',stage02:{extensions:copy}});
      await unexpected.close();
      throw Error('TORI_GUARDED_CANDIDATE_UNEXPECTEDLY_MOUNTED');
    }catch(error){if(!captured||(error as Error).message!=='TORI_DEDICATED_DELETE_UNAVAILABLE')throw error;}
  }finally{await rm(scratch,{recursive:true,force:true,maxRetries:8,retryDelay:75});}
}

export async function startDisposableBranchTreeReview(directory:string,assetsDir:string,review:ReviewOptions={mode:'synthetic'}) {
  const original=lstatSync(directory);
  const root=realpathSync(directory);
  if(!original.isDirectory()||original.isSymbolicLink()||resolve(directory)!==root||!realRoot(root))throw unavailable();
  const modePath=join(root,routeMarker),marker=lstatSync(modePath);
  if(!marker.isFile()||marker.isSymbolicLink()||marker.size>16||readFileSync(modePath,'utf8')!==review.mode)throw unavailable();
  const live=review.mode==='glm-development';
  const ownerLocal=review.mode==='owner-local';
  if(ownerLocal&&review.readDevelopmentCredential)throw unavailable();
  const developmentRoute='mastra-api:zai-coding-plan',developmentModel='glm-5.3-flash';
  const modelId=live?developmentModel:OFFLINE_MODEL_ID;
  const workPath=join(root,'workspaces.sqlite');
  const receiptPath=join(root,acceptedName);
  const digest=sourceId();
  function readRelease():string|undefined {
    const file=lstatSync(receiptPath,{throwIfNoEntry:false});
    if(!file)return;
    if(!file.isFile()||file.isSymbolicLink()||file.size>1024)throw unavailable();
    const receipt=JSON.parse(readFileSync(receiptPath,'utf8'));
    if(Object.keys(receipt).length!==6||receipt.sourceStamp!==digest||receipt.actionId!==TREE_DELETE_ACTION||
      receipt.resourceId!==TREE_DELETE_RESOURCE||receipt.effect!=='irreversible'||receipt.execution!=='governed-owner-command'||
      !/^v1_[a-f0-9]{64}$/.test(receipt.releaseVersion))throw unavailable();
    return receipt.releaseVersion;
  }
  if(review.generatedStage02&&(review.mode!=='synthetic'||review.stage02||review.readDevelopmentCredential))throw unavailable();
  if(review.openCumulative&&(!ownerLocal||review.generatedStage02||review.stage02))throw unavailable();
  if(!review.openCumulative&&!review.generatedStage02&&lstatSync(join(root,'extension-releases.sqlite'),{throwIfNoEntry:false}))throw unavailable();
  let freezing=false,mutations=0;
  const transitionGate={
    begin(){if(freezing)return false;mutations++;return true;},
    end(){mutations--;},
  };
  async function freeze(){
    if(freezing||mutations!==0)throw new Stage02Error('BUSY');
    freezing=true;
    try{
      if(unconfirmedGrantPending())throw new Stage02Error('BUSY');
      const control=openDatabase({path:join(root,'switch-control.sqlite'),busyTimeoutMs:250});
      try{
        if(control.db.prepare("SELECT 1 FROM vict_agent_turn WHERE status NOT IN ('completed','failed','cancelled') LIMIT 1").get())
          throw new Stage02Error('BUSY');
      }finally{control.close();}
      const db=openDatabase({path:workPath,busyTimeoutMs:250});
      try{
        if(db.db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='tori_conversation_deletion_fence'").get()&&
          db.db.prepare("SELECT 1 FROM tori_conversation_deletion_fence WHERE state='deleting' LIMIT 1").get())
          throw new Stage02Error('BUSY');
      }finally{db.close();}
    }catch(error){freezing=false;throw error;}
  }
  function unconfirmedGrantPending(){
    const db=openDatabase({path:workPath,busyTimeoutMs:250});
    try{return !!db.db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='tori_conversation_deletion_grant'").get()&&
      !!db.db.prepare('SELECT 1 FROM tori_conversation_deletion_grant WHERE expires > ? LIMIT 1').get(Date.now());}
    finally{db.close();}
  }
  function commitRelease(expected:string,record:Readonly<{releaseVersion:string}>){
    if(readRelease()!==expected)throw unavailable();
    const temp=receiptPath+'.'+randomUUID()+'.pending';
    try{
      const fd=openSync(temp,'wx',0o600);
      try{writeFileSync(fd,JSON.stringify(record));fsyncSync(fd);}finally{closeSync(fd);}
      // Same directory and storage volume, so no partially written accepted receipt
      // is ever visible. Sidecar names are never read as active authority.
      renameSync(temp,receiptPath);
      if(process.platform!=='win32'){
        const dir=openSync(root,'r');
        try{fsyncSync(dir);}finally{closeSync(dir);}
      }
    }finally{rmSync(temp,{force:true});}
    if(readRelease()!==record.releaseVersion)throw unavailable();
  }
  function assertSelectionCanChange(){
    if(unconfirmedGrantPending())throw new Stage02Error('BUSY');
    const db=openDatabase({path:workPath,busyTimeoutMs:250});
    try{
      if(db.db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='tori_conversation_deletion_fence'").get()&&
        db.db.prepare("SELECT 1 FROM tori_conversation_deletion_fence WHERE state='deleting' LIMIT 1").get())
        throw new Stage02Error('BUSY');
    }finally{db.close();}
  }
  let recoveredCount=0;
  function makeDomain(permit:DedicatedDeletionStartupPermit,release:string,phase:'warm'|'cold'){
    const known=()=>verifyDedicatedBranchTreeReview(root,permit);
    const isOwnedTree=(target:OwnerConversationDeleteTreeTarget)=>known()&&target.actorId===ownerId&&target.releaseVersion===release&&
      (!review.openCumulative||!hasCumulativeChatData(root,target));
    const verified=new Map<string,OwnerConversationDeleteTreeTarget>();
    let busyNow=false;
    function openState(){
      if(!known())throw unavailable();
      return openWorkspaceStore(workPath,{ownerActorId:ownerId,sharedConversation:true,deletionQualification:{
        capture(scope){
          const target=verified.get(scope.chatId);
          if(!target||target.workspaceId!==scope.workspaceId||target.actorId!==scope.actorId||target.tree.nativeRootId!==scope.threadId)return;
          return {releaseVersion:release,lineageRevision:target.lineageRevision,status:'exclusive-tree',tree:target.tree,busy:busyNow};
        },
        hasExclusiveLeaf:()=>false,canErase:()=>false,
        hasExclusiveTree:f=>known()&&f.target.actorId===ownerId&&f.target.releaseVersion===release&&!!f.target.tree,
        canEraseTree:isOwnedTree,
      }});
    }
    function withState<T>(read:(authority:NonNullable<ReturnType<typeof openState>['deletionAuthority']>)=>T):T{
      const state=openState();
      try{if(!state.deletionAuthority)throw unavailable();return read(state.deletionAuthority);}finally{state.close();}
    }
    const treeCoordinator=createDedicatedBranchTreeCleanup({directory:root,startup:permit,selectedReleaseVersion:release,phase,
      openAppAuthority(){const state=openState();if(!state.deletionAuthority){state.close();throw unavailable();}return {authority:state.deletionAuthority,close:()=>state.close()};},
      ...(phase==='cold'?{openGuardedNative:verifyArchivedFence=>openGuardedBranchTreeNative({
        directory:root,startup:permit,mode:'reopen-existing',verifyArchivedFence,
      })}:{}),
    });
    const authority={
      transaction<T>(callback:(tx:OwnerConversationDeleteTransaction)=>T):T{
        return withState(a=>a.transaction(callback));
      },
      listDeleting:()=>withState(a=>a.listDeleting()),
      canErase:()=>false,
      canEraseTree:isOwnedTree,
    };
    const command=new OwnerConversationDeleteCommand({
      authority,treeCoordinator,coordinator:{async deleteConversation(){throw unavailable();}},
    });
    let lane=Promise.resolve();
    async function withCapture<T>(input:ArchivedTreeSelection,capture:()=>Promise<OwnerConversationDeleteTreeTarget>,run:()=>T|Promise<T>){
      const previous=lane;
      let releaseLane=()=>{};
      lane=new Promise<void>(done=>{releaseLane=done;});
      await previous;
      try{
        const target=await capture();
        const control=openDatabase({path:join(root,'switch-control.sqlite'),busyTimeoutMs:250});
        try{
          busyNow=target.tree.controlThreadIds.some(id=>!!control.db.prepare("SELECT 1 FROM vict_agent_turn WHERE thread_id=? AND status NOT IN ('completed','failed','cancelled') LIMIT 1").get(id));
        }finally{control.close();}
        verified.set(input.chatId,target);
        return await run();
      }finally{verified.delete(input.chatId);busyNow=false;releaseLane();}
    }
    return {command,withState,withCapture,authority};
  }
  return openDedicatedDeletionHost({directory:root,mode:'branch-tree-review',
    async recover(permit){
      const release=readRelease();
      if(!release){
        if(lstatSync(workPath,{throwIfNoEntry:false}))throw unavailable();
        return {pending:0};
      }
      const cleanup=makeDomain(permit,release,'cold');
      const original=cleanup.authority.listDeleting();
      if(review.openCumulative&&original.length){
        const path=join(root,'extension-releases.sqlite'),file=lstatSync(path);
        if(!file.isFile()||file.isSymbolicLink()||realpathSync(path)!==path)throw unavailable();
        const control=new DatabaseSync(path,{readOnly:true});
        try{
          const selected=control.prepare('SELECT release_version FROM vict_release_selection WHERE application_id=? ORDER BY selection_revision DESC LIMIT 1')
            .get('tori.stage01-native-conversation');
          if(selected?.release_version!==release||original.some(fence=>fence.target.releaseVersion!==release))throw unavailable();
        }finally{control.close();}
      }
      // The public owner command reopens the real confirmed fence and delegates exact native+Control cleanup.
      await cleanup.command.resumeFenced();
      recoveredCount=cleanup.withState(a=>a.transaction(tx=>original.filter(f=>tx.readFence(f.receiptId)?.state==='deleted').length));
      return {pending:cleanup.authority.listDeleting().length};
    },
    async openRoutes(permit){
      const prior=readRelease();
      const workspaceStore=openWorkspaceStore(workPath,{ownerActorId:ownerId,sharedConversation:true});
      let workspaceId:string;
      try{workspaceId=workspaceStore.ensureDefaultWorkspace(actor).id;}finally{workspaceStore.close();}
      if(review.openCumulative){
        const keyPath=join(root,keyName('owner-local')),keyFile=lstatSync(keyPath);
        if(!keyFile.isFile()||keyFile.isSymbolicLink()||keyFile.size!==32)throw unavailable();
        const vaultKey=readFileSync(keyPath);
        try{
          return await review.openCumulative({
            directory:root,permit,vaultKey,recoveredCount,assertSelectionCanChange,
            createMount(runExclusive){
              const before=readRelease();
              let active=true;
              let confirm:Parameters<typeof createTreeDeleteBinding>[0]['confirm']=async()=>({status:'refused'});
              const binding=createTreeDeleteBinding({actor,workspaceId,confirm:(...args)=>confirm(...args)});
              return {
                options:{dedicatedDeletionStartup:permit,
                  guardedTreeDelete:{binding,mode:before?'reopen-existing':'initialize-fresh',ownerLocalSettings:true}},
                close(){active=false;},
                async attach(runtime,verifiesSelection,notify){
                  const inspected=await runtime.inspectNative?.();
                  const action=inspected?.state==='available'?inspected.deleteOwnerCommand:undefined;
                  const release=inspected?.state==='available'?inspected.selection.releaseVersion:undefined;
                  const live=()=>active&&verifyDedicatedBranchTreeReview(root,permit)&&readRelease()===release;
                  if(!release||!action||action.sourceStamp!==digest||action.releaseVersion!==release||
                    !runtime.guardedDelete||!runtime.inlineVersions||!runtime.installedConversation||
                    !await verifiesSelection(release)||readRelease()!==before)throw unavailable();
                  if(before!==release){
                    assertSelectionCanChange();
                    if(before)commitRelease(before,action);
                    else writeFileSync(receiptPath,JSON.stringify(action),{flag:'wx',mode:0o600});
                  }
                  const ownerOps=makeDomain(permit,release,'warm');
                  const accepts=(chatId:string)=>!hasCumulativeChatData(root,{actorId:ownerId,workspaceId,chatId});
                  const capture=(input:ArchivedTreeSelection)=>{
                    if(!accepts(input.chatId))throw unavailable();
                    const ownership=runtime.inlineVersions!.archivedTreeScope(input.chatId,input.archiveRevision);
                    return captureGuardedArchivedBranchTree({...input,actorId:ownerId,releaseVersion:release,rootThreadId:ownership.rootId,
                      readArchivedScope:()=>ownership,native:{snapshot:runtime.guardedDelete!.nativeSnapshot}});
                  };
                  const current=async()=>live()&&await verifiesSelection(release)&&live();
                  confirm=async(input,id,expectedRelease)=>{
                    if(expectedRelease!==release||!await current())return {status:'refused'};
                    const recorded=ownerOps.withState(a=>a.transaction(tx=>tx.readFence(id)??tx.readGrant(id)));
                    if(!recorded||recorded.target.releaseVersion!==release||!recorded.target.tree)return {status:'refused'};
                    const selection={...input,confirmation:{receiptId:id}};
                    if('state'in recorded)return ownerOps.command.confirm(actor,selection);
                    try{return await ownerOps.withCapture(input,()=>capture(input),()=>ownerOps.command.confirm(actor,selection));}
                    catch{return {status:'refused'};}
                  };
                  return bindArchivedDeletePort({owner:actor,workspaceId,verifiedHostCapability:live,runExclusive,
                    eligible:()=>runtime.chatMetadata?.().flatMap(chat=>{
                      if(!chat.archived||!accepts(chat.id))return [];
                      try{
                        runtime.inlineVersions!.archivedTreeScope(chat.id,chat.revision);
                        return [{chatId:chat.id,archiveRevision:chat.revision}];
                      }catch{return [];}
                    })??[],
                    command:{
                      async prepare(from,input){
                        if(from!==actor||!isSelection(input)||!await current())return {status:'refused'};
                        try{return await ownerOps.withCapture(input,()=>capture(input),()=>ownerOps.command.prepare(actor,input));}
                        catch{return {status:'refused'};}
                      },
                      cancel:(from,input)=>from===actor?ownerOps.command.cancel(actor,input):{status:'refused'},
                      async confirm(from,input){
                        if(from!==actor||!isSelection(input)||!('confirmation'in input)||!input.confirmation||
                          typeof input.confirmation!=='object'||!('receiptId'in input.confirmation)||
                          typeof input.confirmation.receiptId!=='string')return {status:'refused'};
                        return runtime.guardedDelete!.dispatch({workspaceId:input.workspaceId,chatId:input.chatId,
                          archiveRevision:input.archiveRevision},input.confirmation.receiptId);
                      },
                    },notifyWorkspaceChanged:notify});
                },
              };
            },
          });
        }finally{vaultKey.fill(0);}
      }
      const productKeyPath=review.generatedStage02?join(root,keyName('synthetic')):undefined;
      const productKeyFile=productKeyPath?lstatSync(productKeyPath):undefined;
      if(productKeyFile&&(!productKeyFile.isFile()||productKeyFile.isSymbolicLink()||productKeyFile.size!==32))throw unavailable();
      const productKey=productKeyPath?readFileSync(productKeyPath):undefined;
      let product:GuardedStage02Product|undefined;
      try{if(productKey)product=await review.generatedStage02!.open({prior,vaultKey:productKey,permit,freeze});}
      finally{productKey?.fill(0);}
      const stage02=product?.stage02??review.stage02;
      const transition=stage02?.transition;
      try{
      if(stage02&&!prior)throw unavailable();
      const promoting=!!transition&&transition.toRelease!==prior;
      if(promoting&&(!prior||prior!==transition!.fromRelease||
        !Number.isSafeInteger(transition!.selectionRevision)||transition!.selectionRevision<1||unconfirmedGrantPending()))
        throw unavailable();
      let verifyMountedRelease:()=>Promise<boolean>=async()=>!stage02;
      let domain:ReturnType<typeof makeDomain>|undefined;
      let resolveCapture:((input:ArchivedTreeSelection)=>Promise<OwnerConversationDeleteTreeTarget>)|undefined;
      const binding=createTreeDeleteBinding({actor,workspaceId,async confirm(input,id,expectedRelease){
        const active=domain;
        if(!active||!resolveCapture||readRelease()!==expectedRelease||!await verifyMountedRelease())return {status:'refused'};
        const recorded=active.withState(a=>a.transaction(tx=>tx.readFence(id)??tx.readGrant(id)));
        if(!recorded||recorded.target.releaseVersion!==expectedRelease||!recorded.target.tree)return {status:'refused'};
        const selection={...input,confirmation:{receiptId:id}};
        if('state'in recorded)return active.command.confirm(actor,selection);
        try{return await active.withCapture(input,()=>resolveCapture!(input),()=>active.command.confirm(actor,selection));}
        catch{return {status:'refused'};}
      }});
      const keyPath=join(root,keyName(review.mode)),keyFile=lstatSync(keyPath);
      if(!keyFile.isFile()||keyFile.isSymbolicLink()||keyFile.size!==32)throw unavailable();
      const key=readFileSync(keyPath);
      const qualifiedPlan=ownerLocal?createOwnerProviderSetup():undefined;
      const plan=qualifiedPlan?.provider;
      const nativeThinking=qualifiedPlan?.nativeThinking??(live?getMastraZaiCodingPlanReasoning():undefined);
      const adapters=qualifiedPlan?qualifiedPlan.adapters:
        live?createMastraApiCatalogAdapters(nativeThinking).flatMap(adapter=>{
        if(adapter.routeId!==developmentRoute)return [];
        const models=adapter.models.filter(model=>model.id===developmentModel);
        return models.length===1?[{...adapter,models}]:[];
      }):[review.generatedStage02?.adapter??{
        routeId:GENERATED_GUARDED_PROVIDER_ROUTE,providerId:OFFLINE_MODEL_PROVIDER,models:[{id:OFFLINE_MODEL_ID}],
        async probe(){return 'passed' as const;},
        prepare(){return createDeterministicOfflineModel({script:new Proxy({},{get:()=>({kind:'text',text:'Local tree qualification response.'})})});},
      }];
      if(ownerLocal?adapters.length<2:adapters.length!==1){key.fill(0);throw unavailable();}
      const runtime=await openOwnerConfiguredNativeConversation({directory:root,vaultKey:key,
        dedicatedDeletionStartup:permit,guardedTreeDelete:{binding,mode:prior?'reopen-existing':'initialize-fresh',...(ownerLocal?{ownerLocalSettings:true as const}:live?{developmentGlm:true as const}:{})},
        experimentalInlineVersionReview:ownerLocal?'guarded-owner-local-settings':live?'approved-development-glm':true,
        modeId:'chat-only',sharedConversation:true,adapters,
        ...(qualifiedPlan?{providerApprovedSummary:qualifiedPlan.providerApprovedSummary}:{}),
        ...(nativeThinking?{nativeThinking}:{}),
        ...(stage02?{extensions:{
          ...stage02.extensions,
          async authorizeSelection(candidate){
            if(candidate.releaseVersion!==(transition?.toRelease??prior))return;
            const authority=await stage02.extensions.authorizeSelection(candidate);
            return !transition||authority?.selectionRevision===transition.selectionRevision?authority:undefined;
          },
        }}:{}),
      }).finally(()=>key.fill(0));
      try{
        const inspected=await runtime.inspectNative?.();
        if(!inspected||inspected.state!=='available'||!inspected.deleteOwnerCommand||
          inspected.deleteOwnerCommand.sourceStamp!==digest||inspected.deleteOwnerCommand.releaseVersion!==inspected.selection.releaseVersion||
          (prior&&prior!==inspected.selection.releaseVersion&&!promoting)||!runtime.guardedDelete||!runtime.inlineVersions||
          !runtime.installedConversation||!runtime.providerConnections)throw unavailable();
        const release=inspected.selection.releaseVersion;
        if(stage02){
          const mounted=runtime.extensionNative;
          if(!mounted||mounted.selection.releaseVersion!==release||mounted.candidate.releaseVersion!==release)throw unavailable();
          verifyMountedRelease=async()=>{
            try{
              const selected=await stage02.extensions.authorizeSelection(mounted.candidate);
              return selected?.selectionRevision===mounted.selection.selectionRevision&&readRelease()===release;
            }catch{return false;}
          };
          if(transition&&(release!==transition.toRelease||mounted.selection.selectionRevision!==transition.selectionRevision))
            throw unavailable();
          if(promoting){
            const selected=await stage02.extensions.authorizeSelection(mounted.candidate);
            if(selected?.selectionRevision!==transition!.selectionRevision||unconfirmedGrantPending())throw unavailable();
            commitRelease(prior!,inspected.deleteOwnerCommand);
          }
          if(!await verifyMountedRelease())throw unavailable();
        }else if(!prior){
          writeFileSync(receiptPath,JSON.stringify(inspected.deleteOwnerCommand),{flag:'wx',mode:0o600});
        }
        const ownerOps=domain=makeDomain(permit,release,'warm');
        resolveCapture=(input)=>{
          const ownership=runtime.inlineVersions!.archivedTreeScope(input.chatId,input.archiveRevision);
          return captureGuardedArchivedBranchTree({...input,actorId:ownerId,releaseVersion:release,rootThreadId:ownership.rootId,
            readArchivedScope:()=>ownership,native:{snapshot:runtime.guardedDelete!.nativeSnapshot}});
        };
        const provider=runtime.providerConnections;
        const settings=await provider.view();
        if(!ownerLocal&&settings.connections.length===0){
          const raw=live?await review.readDevelopmentCredential?.():'generated-offline-guarded-review';
          if(!raw||(live&&!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(raw)))throw unavailable();
          const added=await provider.mutate({action:'add',revision:settings.revision,routeId:adapters[0]!.routeId,
            label:live?'Disposable development GLM':'Disposable guarded fixture',modelIds:[modelId],secret:raw});
          const connectionId=added.view.connections[0]!.id;
          const enabled=await provider.mutate({action:'set-enabled',revision:added.view.revision,connectionId,enabled:true});
          await provider.mutate({action:'set-default',revision:enabled.view.revision,selection:{connectionId,modelId,modeId:'chat-only',tools:[]}});
        }
        const ports=createWorkspacePorts(runtime,{...(live||ownerLocal?{}:{qualificationMode:'synthetic' as const}),installedConversation:runtime.installedConversation});
        const deletion=bindArchivedDeletePort({owner:actor,workspaceId,verifiedHostCapability:()=>verifyDedicatedBranchTreeReview(root,permit)&&readRelease()===release,
          eligible:()=>runtime.chatMetadata?.().flatMap(chat=>{
            if(!chat.archived)return [];
            try{runtime.inlineVersions!.archivedTreeScope(chat.id,chat.revision);return [{chatId:chat.id,archiveRevision:chat.revision}];}
            catch{return [];}
          })??[],
          command:{
            async prepare(from,input){
              if(from!==actor||!isSelection(input)||!resolveCapture||!await verifyMountedRelease())return {status:'refused'};
              try{return await ownerOps.withCapture(input,()=>resolveCapture!(input),()=>ownerOps.command.prepare(actor,input));}
              catch{return {status:'refused'};}
            },
            cancel:(from,input)=>from===actor?ownerOps.command.cancel(actor,input):{status:'refused'},
            async confirm(from,input){
              if(from!==actor||!isSelection(input)||!('confirmation'in input)||!input.confirmation||
                typeof input.confirmation!=='object'||!('receiptId'in input.confirmation)||typeof input.confirmation.receiptId!=='string')return {status:'refused'};
              return runtime.guardedDelete!.dispatch({workspaceId:input.workspaceId,chatId:input.chatId,archiveRevision:input.archiveRevision},input.confirmation.receiptId);
            },
          },notifyWorkspaceChanged:ports.notifyWorkspaceChanged,
        });
        const providerSignIn=plan?createEnvironmentPlanSignIn({hostId:'urn:uuid:'+randomUUID(),connections:provider,begin:plan.start}):undefined;
        await product?.attach(runtime);
        const server=await startLocalWorkspaceServer({assetsDir,instructions:runtime.instructions,inspectNative:runtime.inspectNative,
          ...(product?{stage02:product.port,transitionGate}:{}),
          ...(providerSignIn?{providerSignIn}:{}),
          providerConnections:provider,agentManagement:runtime.agentManagement,agentInstructions:runtime.agentInstructions,
          createWorkspacePort:session=>{
            const port=ports(session);
            const project=(view:Awaited<ReturnType<typeof port.read>>)=>recoveredCount>0?{...view,archiveDeletionRecovered:recoveredCount}:view;
            return {...port,read:async()=>project(await port.read()),
              subscribe:onView=>port.subscribe(view=>onView(project(view)))};
          },archivedDeletion:deletion,
        });
        return {runtime,server,close:async()=>{try{await server.close();}finally{try{await product?.close();}finally{await runtime.close();}}}};
      }catch(err){await runtime.close();throw err;}
      }catch(error){await product?.close();throw error;}
    },
  });
}

function isSelection(value:unknown):value is ArchivedTreeSelection&Record<string,unknown>{
  return !!value&&typeof value==='object'&&'workspaceId'in value&&typeof value.workspaceId==='string'&&
    'chatId'in value&&typeof value.chatId==='string'&&'archiveRevision'in value&&typeof value.archiveRevision==='number'&&
    Number.isSafeInteger(value.archiveRevision)&&value.archiveRevision>0;
}
