import type {ReviewedMcpConnectionAuthority} from './reviewed-mcp-connection.ts';
import {bindStaticExtensionRead,openStaticExtensionRead,type StaticReadModelRoute} from './static-extension-read.ts';
import {loadExtensionPackage,type ResolvedExtensionCandidate} from '../extensions/index.ts';
import {sameExtensionActivation,type ExtensionActivation,type ExtensionLifecycle,type ExtensionSurfaceResponse,
  type ExtensionSurfaceRequest,type TrustedWorkspaceExtension,type WorkspaceExtensionHost,type WorkspaceExtensionRuntime,
  type WorkspaceExtensionSurface,type WorkspaceExtensionMount,type WorkspaceExtensionReference} from '../extensions/ui-contract.ts';
import type {Stage02Selection,SelectedStage02Package} from './stage02-environment.ts';

type CoreContext=Omit<WorkspaceExtensionHost,'extensionId'|'lifecycle'|'current'|'readDocument'|'startAgentTurn'>;
type Options=CoreContext&{
  definitions:readonly TrustedWorkspaceExtension[];
  staticReadRoutes?:readonly StaticReadModelRoute[];
  reviewedMcpConnection?:ReviewedMcpConnectionAuthority;
  mount():WorkspaceExtensionMount|undefined;
  selected():readonly SelectedStage02Package[];
  policyEpoch(extensionId:string):number|undefined;
  readSelection():Promise<Stage02Selection|undefined>;
  readMountedDocument(id:string,revision:string):ReturnType<WorkspaceExtensionHost['readDocument']>;
  startScopedAgentTurn(activation:ExtensionActivation,...args:Parameters<WorkspaceExtensionHost['startAgentTurn']>):ReturnType<WorkspaceExtensionHost['startAgentTurn']>;
};
const denied={status:404,body:{ok:false,code:'EXTENSION_UNAVAILABLE'}} as const;
const stale={status:409,body:{ok:false,code:'EXTENSION_STALE'}} as const;
export async function openWorkspaceExtensions(options:Options){
  const staticReadRoutes=Object.freeze((options.staticReadRoutes??[]).map(route=>Object.freeze({...route})));
  const rows=options.definitions.map(definition=>{
    const snapshot=loadExtensionPackage(definition.directory);
    const data=Object.getOwnPropertyDescriptor(definition,'staticRead');
    if(data&&(!('value' in data)||'open' in definition))throw Error('TORI_STATIC_EXTENSION_READ_INVALID');
    const staticRead=data&&bindStaticExtensionRead(data.value,snapshot,definition.implementationDigest);
    return {definition,snapshot,id:snapshot.manifest.id,version:snapshot.manifest.version,staticRead,
      implementationDigest:staticRead?.digest??definition.implementationDigest};
  });
  const providerKey=(id:string,version:string)=>JSON.stringify([id,version]);
  const families=new Map<string,typeof rows>();
  const exactKeys=new Set<string>();
  for(const row of rows){
    const key=providerKey(row.id,row.version);
    if(exactKeys.has(key))throw new Error('TORI_DUPLICATE_WORKSPACE_EXTENSION');
    exactKeys.add(key);
    const family=families.get(row.id)??[];
    family.push(row);families.set(row.id,family);
  }
  const coVersioned=new Set([...families].filter(([,family])=>family.length>1).map(([id])=>id));
  for(const id of coVersioned){
    let prior:readonly bigint[]|undefined;
    for(const member of families.get(id)??[]){
      if(!/^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/u.test(member.version))
        throw new Error('TORI_WORKSPACE_EXTENSION_VERSION_ORDER_INVALID');
      const next=member.version.split('.').map(n=>BigInt(n));
      const index=prior?next.findIndex((n,i)=>n!==prior![i]):-1;
      if(prior&&(index<0||next[index]!<=prior[index]!))throw new Error('TORI_WORKSPACE_EXTENSION_VERSION_ORDER_INVALID');
      prior=next;
    }
  }
  for(const row of rows){
    const manifest=row.snapshot.manifest;
    if(coVersioned.has(row.id)&&(manifest.grants.length||manifest.secretSlots.length||
       manifest.contributions.some(entry=>entry.effect!=='read'||(entry.kind!=='route'&&entry.kind!=='ui'))))
      throw new Error('TORI_WORKSPACE_EXTENSION_VERSIONS_REQUIRE_PASSIVE_UI');
  }
  const selectedRoutesByRelease=new Map<string,ReadonlySet<string>>();
  const routeKey=(extensionId:string,surfaceId:string)=>extensionId+'\n'+surfaceId;
  const routeSelected=(a:ExtensionActivation,surfaceId:string)=>
    selectedRoutesByRelease.get(a.releaseVersion)?.has(routeKey(a.extensionId,surfaceId))===true;
  const opened=new Map<string,{id:string;version:string;runtime:WorkspaceExtensionRuntime}>();
  function selectedEntry(id:string){
    const choices=options.selected().filter(row=>row.id===id);
    if(choices.length===1&&choices[0])return opened.get(providerKey(id,choices[0].version));
  }
  const activeEntry=(id:string)=>selectedEntry(id)?.runtime;
  const unavailableWork=async():Promise<never>=>{throw new Error('TORI_EXTENSION_UNAVAILABLE');};
  type Lease={activation:ExtensionActivation;mounted:WorkspaceExtensionMount;current:WorkspaceExtensionMount};
  const leases=new Map<string,Lease>();
  function capture(extensionId:string):ExtensionActivation|undefined{
    const epoch=options.policyEpoch(extensionId),mount=options.mount();
    if(epoch===undefined||!mount||!activeEntry(extensionId))return;
    return Object.freeze({extensionId,releaseVersion:mount.selection.releaseVersion,selectionOccurrence:mount.selection.occurrence,epoch});
  }
  const lifecycle:ExtensionLifecycle={
    capture,
    isCurrent(activation){return sameExtensionActivation(activation,capture(activation.extensionId));},
    async authorizes(activation){
      if(!lifecycle.isCurrent(activation))return false;
      const selected=await options.readSelection();
      return selected?.releaseVersion===activation.releaseVersion&&selected.occurrence===activation.selectionOccurrence&&lifecycle.isCurrent(activation);
    },
  };
  function current(extensionId:string){
    const activation=capture(extensionId),mounted=options.mount();
    if(!activation||!mounted)return;
    const existing=leases.get(extensionId);
    if(existing?.mounted.host===mounted.host&&sameExtensionActivation(activation,existing.activation))return existing.current;
    const current=Object.freeze({...mounted,host:Object.freeze({
      async dispatch(request:Parameters<WorkspaceExtensionMount['host']['dispatch']>[0],context:unknown){
        if(!await lifecycle.authorizes(activation)||!lifecycle.isCurrent(activation))
          return {ok:false,code:'TORI_EXTENSION_UNAVAILABLE',message:'Extension activation changed.'} as const;
        return mounted.host.dispatch(request,context);
      },
    })});
    leases.set(extensionId,{activation,mounted,current});
    return current;
  }
  try{
    for(const row of rows){
      const extensionId=row.id,key=providerKey(extensionId,row.version);
      const readOnlyVersioned=coVersioned.has(extensionId);
      const isExact=(activation?:ExtensionActivation)=>{
        const chosen=selectedEntry(extensionId);
        return chosen!==undefined&&providerKey(chosen.id,chosen.version)===key&&
          (activation===undefined||activation.extensionId===extensionId&&lifecycle.isCurrent(activation));
      };
      const exactLifecycle:ExtensionLifecycle={
        capture:id=>id===extensionId&&isExact()?capture(id):undefined,
        isCurrent:activation=>isExact(activation),
        async authorizes(activation){return isExact(activation)&&await lifecycle.authorizes(activation)&&isExact(activation);},
      };
      const host:WorkspaceExtensionHost={
        directory:options.directory,ownerActorId:options.ownerActorId,workspaceId:options.workspaceId,now:options.now,
        authorizeSession:readOnlyVersioned?async(...args)=>{
          if(!isExact())return;
          const scope=await options.authorizeSession(...args);
          return isExact()?scope:undefined;
        }:options.authorizeSession,
        stopAgentTurn:readOnlyVersioned?unavailableWork:options.stopAgentTurn,
        readAgentTurn:readOnlyVersioned?async()=>undefined:options.readAgentTurn,
        readTurnReply:readOnlyVersioned?async()=>undefined:options.readTurnReply,
        authorizeChatAnswer:readOnlyVersioned?async()=>undefined:options.authorizeChatAnswer,
        recordChatOffer:readOnlyVersioned?unavailableWork:options.recordChatOffer,
        commitChatAnswer:readOnlyVersioned?unavailableWork:options.commitChatAnswer,
        extensionId,lifecycle:exactLifecycle,current:()=>!readOnlyVersioned&&isExact()?current(extensionId):undefined,
        async readDocument(id,revision){
          const activation=exactLifecycle.capture(extensionId);
          const entry=opened.get(key)?.runtime;
          if(!activation||!entry?.documents.some(x=>x.id===id&&x.revision===revision)||!await exactLifecycle.authorizes(activation))return;
          const result=await options.readMountedDocument(id,revision);
          return exactLifecycle.isCurrent(activation)?result:undefined;
        },
        async startAgentTurn(...args){
          if(readOnlyVersioned)throw new Error('TORI_EXTENSION_UNAVAILABLE');
          const activation=exactLifecycle.capture(extensionId);
          if(!activation||!await exactLifecycle.authorizes(activation))throw new Error('TORI_EXTENSION_UNAVAILABLE');
          return options.startScopedAgentTurn(activation,...args);
        },
      };
      const entry=row.staticRead?openStaticExtensionRead(row.staticRead,host,staticReadRoutes,options.reviewedMcpConnection):await row.definition.open!(host);
      function exact(kind:'route'|'ui'|'action',id:string,revision:string,module?:string){
        return row.snapshot.manifest.contributions.some(value=>value.kind===kind&&value.id===id&&value.revision===revision&&
          (module===undefined||value.module===module));
      }
      if(entry.chatCards?.some(x=>x.extensionId!==extensionId||!exact('ui',x.documentId,x.documentRevision)||!exact('action',x.offerActionId,'1')||!exact('action',x.answerActionId,'1'))||
         entry.surfaces.some(x=>!exact('route',x.id,x.revision))||entry.documents.some(x=>!exact('ui',x.id,x.revision,x.module))){
        await entry.close?.();
        throw new Error('TORI_EXTENSION_UI_REGISTRATION_MISMATCH');
      }
      if(readOnlyVersioned&&(entry.chatCards?.length||entry.chatTools?.length||entry.agentActions?.length||
        entry.capabilities?.length||entry.compilerCapabilities?.length||entry.authorizeDispatch||entry.reconcile||
        entry.deactivated||entry.artifactReference)){
        await entry.close?.();
        throw new Error('TORI_WORKSPACE_EXTENSION_VERSIONS_REQUIRE_PASSIVE_UI');
      }
      opened.set(key,{id:extensionId,version:row.version,runtime:entry});
    }
    return {
      rows,lifecycle,
      cards:[...opened.values()].flatMap(x=>x.runtime.chatCards??[]),
      installed(set:ResolvedExtensionCandidate,releaseVersion:string){
        selectedRoutesByRelease.set(releaseVersion,new Set(set.contributions.filter(x=>x.kind==='route').map(x=>routeKey(x.extensionId,x.id))));
        const has=(extensionId:string,kind:string,id:string,revision:string)=>set.contributions.some(x=>
          x.extensionId===extensionId&&x.kind===kind&&x.id===id&&x.revision===revision);
        const installed=set.lock.packages.flatMap(pkg=>{
          if(!families.has(pkg.id))return [];
          const registered=opened.get(providerKey(pkg.id,pkg.version));
          const descriptor=families.get(pkg.id)?.find(row=>row.version===pkg.version);
          if(!registered||descriptor?.snapshot.digest!==pkg.digest)throw new Error('TORI_EXTENSION_UI_REGISTRATION_MISMATCH');
          return [[registered.id,registered.runtime] as const];
        });
        const names=new Map<string,WorkspaceExtensionRuntime>();
        const documents=installed.flatMap(([extensionId,entry])=>entry.documents.filter(row=>has(extensionId,'ui',row.id,row.revision))
          .map(row=>({...row,extensionId})));
        const capabilities=installed.flatMap(([id,x])=>(x.capabilities??[]).filter(cap=>has(id,'capability',cap.id,cap.revision)));
        const agentActions=installed.flatMap(([id,x])=>(x.agentActions??[]).filter(action=>has(id,'action',action.actionId,'1')));
        for(const [id,entry] of installed)for(const candidate of set.contributions.filter(x=>x.extensionId===id&&x.kind==='action')){
          if(names.has(candidate.id))throw new Error('TORI_EXTENSION_ACTION_DUPLICATE');
          names.set(candidate.id,entry);
        }
        const descriptors=new Map<string,NonNullable<WorkspaceExtensionRuntime['uiExtensions']>[number]>();
        for(const [,entry] of installed)for(const descriptor of entry.uiExtensions??[]){
          const key=descriptor.id+'@'+descriptor.revision;
          const old=descriptors.get(key);
          if(old&&JSON.stringify(old)!==JSON.stringify(descriptor))throw new Error('TORI_EXTENSION_UI_DESCRIPTOR_CONFLICT');
          descriptors.set(key,descriptor);
        }
        return {
          staticReads:set.lock.packages.flatMap(pkg=>{
            const row=families.get(pkg.id)?.find(row=>row.version===pkg.version);
            const s=row?.staticRead;
            return s&&has(pkg.id,'action',s.actionId,s.revision)?[{id:s.actionId,extensionId:pkg.id,revision:s.revision,
              profiles:s.profiles,digest:s.digest,title:row.definition.title,description:s.description,
              inputSchema:{type:'object',properties:{},additionalProperties:false}}]:[];
          }),
          documents,capabilities,agentActions,
          chatTools:installed.flatMap(([id,x])=>(x.chatTools??[]).filter(tool=>has(id,'action',tool.actionId,'1'))),
          contracts:installed.flatMap(([,x])=>x.contracts??[]),
          compilerContracts:installed.flatMap(([,x])=>x.compilerContracts??[]),
          compilerCapabilities:installed.flatMap(([,x])=>x.compilerCapabilities??[]),
          uiExtensions:[...descriptors.values()],
          authorizeDispatch(input:Parameters<NonNullable<WorkspaceExtensionRuntime['authorizeDispatch']>>[0]){
            const entry=names.get(input.request.actionId);
            return entry?.authorizeDispatch?.(input);
          },
        };
      },
      async project(sessionId:string){
        const surfaces:WorkspaceExtensionSurface[]=[],references:WorkspaceExtensionReference[]=[];
        for(const extensionId of families.keys()){
          const entry=activeEntry(extensionId);
          const activation=capture(extensionId);
          if(!entry||!activation||!await lifecycle.authorizes(activation)||
            !await options.authorizeSession(options.ownerActorId,options.workspaceId,sessionId)||!lifecycle.isCurrent(activation))continue;
          const reference=await entry.artifactReference?.(sessionId);
          if(!lifecycle.isCurrent(activation))continue;
          surfaces.push(...entry.surfaces.filter(x=>routeSelected(activation,x.id)).map(({id,revision,title})=>({id,revision,title,activation})));
          if(reference&&routeSelected(activation,reference.surfaceId)&&entry.surfaces.some(x=>x.id===reference.surfaceId))references.push(reference);
        }
        return {extensionSurfaces:surfaces,extensionReferences:references};
      },
      async handle(extensionId:string,surfaceId:string,sessionId:string,request:Omit<ExtensionSurfaceRequest,'activation'|'sessionId'>,
        binding:{occurrence:number;epoch:number},expected?:ExtensionActivation):Promise<ExtensionSurfaceResponse>{
        const activation=capture(extensionId);
        const registration=activeEntry(extensionId)?.surfaces.find(s=>s.id===surfaceId);
        if(!activation||!registration||!routeSelected(activation,surfaceId)||!await lifecycle.authorizes(activation)||
           !await options.authorizeSession(options.ownerActorId,options.workspaceId,sessionId)||!lifecycle.isCurrent(activation))return denied;
        if(binding.occurrence!==activation.selectionOccurrence||binding.epoch!==activation.epoch)return stale;
        if(request.method==='POST'&&(!expected||!sameExtensionActivation(activation,expected)))return stale;
        const result=await registration.handle({...request,activation,sessionId});
        if(!await lifecycle.authorizes(activation))return denied;
        if(request.method==='GET'&&request.tail===''&&result.status===200&&result.body&&typeof result.body==='object'&&!Array.isArray(result.body))
          return {...result,body:{...result.body,activation}};
        return result;
      },
      async deactivated(id:string){
        leases.delete(id);
        await activeEntry(id)?.deactivated?.();
      },
      async reconcile(){for(const id of families.keys())if(capture(id))await activeEntry(id)?.reconcile?.();},
      async close(){await Promise.allSettled([...opened.values()].map(async entry=>await entry.runtime.close?.()));},
    };
  }catch(error){await Promise.allSettled([...opened.values()].map(async entry=>await entry.runtime.close?.()));throw error;}
}
