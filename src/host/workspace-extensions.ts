import {wrapSelectedFormWrite} from './stage04-form-write.ts';
import type {ApplicationPlan, NativeActionResult, NativeSelectedApplicationAssembly} from '@victframework/application';
import {loadExtensionPackage,type ResolvedExtensionCandidate} from '../extensions/index.ts';
import {sameExtensionActivation,validExtensionKey,validNativeProjectionCursor,type ExtensionActivation,type ExtensionLifecycle,type ExtensionSurfaceResponse,
  type ExtensionSurfaceRequest,type TrustedWorkspaceExtension,type WorkspaceExtensionHost,type WorkspaceExtensionRuntime,
  type WorkspaceExtensionSurface,type WorkspaceExtensionMount,type WorkspaceExtensionReference,type NativeFormSurfaceView,type NativeFormProjection} from '../extensions/ui-contract.ts';
import type {Stage02Selection,SelectedStage02Package} from './stage02-environment.ts';

type CoreContext=Omit<WorkspaceExtensionHost,'extensionId'|'lifecycle'|'current'|'readDocument'|'startAgentTurn'>;
type Options=CoreContext&{
  definitions:readonly TrustedWorkspaceExtension[];
  mount():WorkspaceExtensionMount|undefined;
  selected():readonly SelectedStage02Package[];
  policyEpoch(extensionId:string):number|undefined;
  readSelection():Promise<Stage02Selection|undefined>;
  readMountedPlan():Readonly<{generation:string;releaseVersion:string;plan:ApplicationPlan;assembly?:NativeSelectedApplicationAssembly}>|undefined;
  readMountedDocument(id:string,revision:string):ReturnType<WorkspaceExtensionHost['readDocument']>;
  startScopedAgentTurn(activation:ExtensionActivation,...args:Parameters<WorkspaceExtensionHost['startAgentTurn']>):ReturnType<WorkspaceExtensionHost['startAgentTurn']>;
};
const denied={status:404,body:{ok:false,code:'EXTENSION_UNAVAILABLE'}} as const;
const stale={status:409,body:{ok:false,code:'EXTENSION_STALE'}} as const;
export async function openWorkspaceExtensions(options:Options){
  const rowFor=(definition:TrustedWorkspaceExtension)=>{
    const snapshot=loadExtensionPackage(definition.directory);
    return {definition,snapshot,id:snapshot.manifest.id,version:snapshot.manifest.version};
  };
  const rows:ReturnType<typeof rowFor>[]=[];
  const selectedRoutesByRelease=new Map<string,ReadonlySet<string>>();
  const routeKey=(extensionId:string,surfaceId:string)=>extensionId+'\n'+surfaceId;
  const routeSelected=(a:ExtensionActivation,surfaceId:string)=>
    selectedRoutesByRelease.get(a.releaseVersion)?.has(routeKey(a.extensionId,surfaceId))===true;
  const selectedForms=new Map<string,ResolvedExtensionCandidate['contributions']>();
  function formView(activation:ExtensionActivation, surfaceId:string){
    const mounted=options.readMountedPlan();
    const host=options.mount();
    if(!mounted||!host||mounted.generation!==host.generation||mounted.releaseVersion!==activation.releaseVersion||
      host.selection.occurrence!==activation.selectionOccurrence||host.selection.releaseVersion!==activation.releaseVersion)return;
    const {plan}=mounted;
    const source=selectedForms.get(activation.releaseVersion)?.filter(row=>row.extensionId===activation.extensionId);
    const routeRef=source?.find(row=>row.kind==='route'&&row.id===surfaceId&&row.effect==='read'&&row.scope==='workspace');
    const compiled=plan.routes.find(row=>row.route.id===surfaceId);
    const owned=(id:string)=>id.startsWith(activation.extensionId+'.');
    if(!routeRef||!compiled?.screen||!owned(compiled.screen.id)||compiled.route.redirect||!/^\/[a-z0-9/-]+$/.test(compiled.route.path)||
      compiled.screen.uiDocument||compiled.screen.breadcrumbs?.length)return;
    const surfaces=compiled.screen.layout.flatMap(region=>region.surfaces);
    const forms=surfaces.filter(surface=>surface.role==='form');
    if(forms.length!==1||surfaces.some(surface=>surface.role!=='form'&&surface.role!=='text'))return;
    const formSurface=forms[0]!;
    if(formSurface.role!=='form'||!owned(formSurface.id)||!owned(formSurface.formId)||formSurface.viewId)return;
    const form=plan.forms[formSurface.formId];
    const action=form&&plan.actions[form.submitActionId];
    const actionRef=action&&source?.find(row=>row.kind==='action'&&row.id===action.id&&row.revision===action.revision&&
      row.effect==='write'&&row.scope==='workspace'&&row.module===routeRef.module&&
      row.contract===form.inputContractId+'@'+form.inputContractRevision);
    if(!form||action?.kind!=='capability'||!actionRef||
      form.inputContractId!==action.inputContractId||form.inputContractRevision!==action.inputContractRevision)return;
    const cap=source?.find(row=>row.kind==='capability'&&row.id===action.capabilityId&&row.revision===action.capabilityRevision&&
      row.effect==='write'&&row.scope==='workspace'&&row.contract===actionRef.contract);
    const workflow=mounted.assembly?.schema==='vict.native-composed-application-assembly@1'&&
      mounted.assembly.workflows.find(row=>row.actionId===action.id);
    if(!cap||!workflow||!source?.some(row=>row.kind==='workflow'&&row.id===workflow.graphId&&
      row.effect==='write'&&row.scope==='workspace'&&row.contract===actionRef.contract))return;
    const {nav:_, ...route}=compiled.route;
    const view:NativeFormSurfaceView={
      path:route.path,plan:{applicationId:plan.applicationId,applicationRevision:plan.applicationRevision,applicationVersion:plan.applicationVersion,
        routes:[{route,screen:compiled.screen}],screens:{[compiled.screen.id]:compiled.screen},views:{},forms:{[form.formId]:form},actions:{[action.id]:action},components:[],manifest:{}},
    };
    return {view,actionId:action.id,fields:form.fields??[],generation:mounted.generation};
  }
  const opened=new Map<string,WorkspaceExtensionRuntime>();
  // A trusted extension still supplies only text projected onto its declared columns.
  // Unknown fields never enter the response, and cursor faults are explicit.
  function sanitizeProjection(page:NativeFormProjection):NativeFormProjection|undefined {
    const keys=new Set<string>(),ids=new Set<string>();
    if(!Array.isArray(page.columns)||!page.columns.length||!Array.isArray(page.rows)||
      (page.nextCursor!==null&&(!validNativeProjectionCursor(page.nextCursor)||!page.rows.length)))return;
    for(const col of page.columns){
      if(!col||!validExtensionKey(col.key)||typeof col.label!=='string'||!col.label.trim()||keys.has(col.key))return;
      keys.add(col.key);
    }
    if(page.groupBy!==undefined&&!keys.has(page.groupBy))return;
    if(page.summary!==undefined&&(!Array.isArray(page.summary)||page.summary.some(
      item=>!item||typeof item.label!=='string'||!item.label.trim()||typeof item.value!=='string')))return;
    const rows:NativeFormProjection['rows'][number][]=[];
    for(const row of page.rows){
      if(!row||!validExtensionKey(row.id)||ids.has(row.id)||!row.fields||Array.isArray(row.fields)||typeof row.fields!=='object')return;
      ids.add(row.id);
      if(Object.keys(row.fields).some(key=>!keys.has(key)||typeof row.fields[key]!=='string'))return;
      if(page.groupBy!==undefined&&(!Object.hasOwn(row.fields,page.groupBy)||!row.fields[page.groupBy]?.trim()))return;
      rows.push({id:row.id,fields:Object.fromEntries(Object.entries(row.fields))});
    }
    return {columns:page.columns.map(({key,label})=>({key,label})),rows,nextCursor:page.nextCursor,
      ...(page.groupBy===undefined?{}:{groupBy:page.groupBy}),
      ...(page.summary===undefined?{}:{summary:page.summary.map(({label,value})=>({label,value}))})};
  }
  type Lease={activation:ExtensionActivation;mounted:WorkspaceExtensionMount;current:WorkspaceExtensionMount};
  const leases=new Map<string,Lease>();
  function capture(extensionId:string):ExtensionActivation|undefined{
    const epoch=options.policyEpoch(extensionId),mount=options.mount();
    if(epoch===undefined||!mount||!opened.has(extensionId)||!options.selected().some(row=>row.id===extensionId))return;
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
  async function register(definition:TrustedWorkspaceExtension,dynamic:boolean){
      const row=rowFor(definition),extensionId=row.id;
      if(rows.some(item=>item.id===row.id))throw new Error('TORI_DUPLICATE_WORKSPACE_EXTENSION');
      const entry=await row.definition.open({
        directory:options.directory,ownerActorId:options.ownerActorId,workspaceId:options.workspaceId,now:options.now,
        readChatToolStatus:options.readChatToolStatus,
        authorizeSession:options.authorizeSession,stopAgentTurn:options.stopAgentTurn,readAgentTurn:options.readAgentTurn,
        readTurnReply:options.readTurnReply,authorizeChatAnswer:options.authorizeChatAnswer,
        recordChatOffer:options.recordChatOffer,commitChatAnswer:options.commitChatAnswer,
        extensionId,lifecycle,current:()=>current(extensionId),
        async readDocument(id,revision){
          const activation=capture(extensionId);
          const entry=opened.get(extensionId);
          if(!activation||!entry?.documents.some(x=>x.id===id&&x.revision===revision)||!await lifecycle.authorizes(activation))return;
          const result=await options.readMountedDocument(id,revision);
          return lifecycle.isCurrent(activation)?result:undefined;
        },
        async startAgentTurn(...args){
          const activation=capture(extensionId);
          if(!activation||!await lifecycle.authorizes(activation))throw new Error('TORI_EXTENSION_UNAVAILABLE');
          return options.startScopedAgentTurn(activation,...args);
        },
      });
      function exact(kind:'route'|'ui'|'action'|'skill',id:string,revision:string,module?:string){
        return row.snapshot.manifest.contributions.some(value=>value.kind===kind&&value.id===id&&value.revision===revision&&
          (module===undefined||value.module===module));
      }
      if(entry.chatCards?.some(x=>x.extensionId!==extensionId||!exact('ui',x.documentId,x.documentRevision)||!exact('action',x.offerActionId,'1')||!exact('action',x.answerActionId,'1'))||
         entry.surfaces.some(x=>!exact('route',x.id,x.revision))||entry.documents.some(x=>!exact('ui',x.id,x.revision,x.module))){
        await entry.close?.();
        throw new Error('TORI_EXTENSION_UI_REGISTRATION_MISMATCH');
      }
      if(entry.chatSkills?.some(source=>!exact('skill',source.id,source.manifestRevision)||
        source.skill.extensionId!==extensionId||
        !row.snapshot.manifest.contributions.some(item=>item.kind==='skill'&&item.id===source.id&&item.effect==='read'&&item.scope==='workspace'))){
        await entry.close?.();
        throw new Error('TORI_EXTENSION_CHAT_SKILL_MANIFEST_MISMATCH');
      }
      for(const tool of entry.chatTools??[]){
        if(!tool.write)continue;
        const manifest=row.snapshot.manifest;
        const action=manifest.contributions.find(x=>x.kind==='action'&&x.id===tool.actionId&&x.revision==='1');
        const cap=manifest.contributions.find(x=>x.kind==='capability'&&x.id===tool.write!.capabilityId&&
          x.revision===tool.write!.capabilityRevision);
        const input=tool.input&&tool.input.id+'@'+tool.input.revision;
        // The pinned capability-only graph manifest omits adapter idempotency
        // metadata. Require it on the exact registered effect before mounting.
        const implementation=entry.capabilities?.find(x=>x.id===tool.write!.capabilityId&&x.revision===tool.write!.capabilityRevision);
        if(!input||action?.effect!=='write'||cap?.effect!=='write'||action.contract!==input||cap.contract!==input||
          action.scope!=='workspace'||cap.scope!=='workspace'||implementation?.effect!=='write'||implementation.idempotency!=='keyed'||
          tool.write.permissions.some(x=>!manifest.grants.includes(x))){
          await entry.close?.();
          throw Error('TORI_EXTENSION_CHAT_WRITE_MANIFEST_MISMATCH');
        }
      }
      // Existing chat-card registrations use a host-owned startup binding;
      // adding one requires a separate qualified runtime registration path.
      if(dynamic&&entry.chatCards?.length){await entry.close?.();throw new Error('TORI_DYNAMIC_CARD_NOT_SUPPORTED');}
      opened.set(extensionId,entry);
      rows.push(row);
      return row;
  }
  try{
    for(const definition of options.definitions)await register(definition,false);
    return {
      rows,lifecycle,
      registerStaged:(definition:TrustedWorkspaceExtension)=>register(definition,true),
      cards:[...opened.values()].flatMap(x=>x.chatCards??[]),
      installed(set:ResolvedExtensionCandidate,releaseVersion:string){
        selectedRoutesByRelease.set(releaseVersion,new Set(set.contributions.filter(x=>x.kind==='route').map(x=>routeKey(x.extensionId,x.id))));
        selectedForms.set(releaseVersion,set.contributions);
        const has=(extensionId:string,kind:string,id:string,revision:string)=>set.contributions.some(x=>
          x.extensionId===extensionId&&x.kind===kind&&x.id===id&&x.revision===revision);
        const installed=[...opened].filter(([id])=>set.lock.packages.some(pkg=>pkg.id===id));
        const origin=(id:string)=>{
          const row=rows.find(item=>item.id===id)!;
          return Object.freeze({id,title:row.definition.title,version:row.version});
        };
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
          documents,capabilities,agentActions,
          chatTools:installed.flatMap(([id,x])=>(x.chatTools??[]).filter(tool=>has(id,'action',tool.actionId,'1'))
            .map(tool=>({...tool,origin:origin(id)}))),
          chatSkills:installed.flatMap(([id,x])=>(x.chatSkills??[]).filter(source=>has(id,'skill',source.id,source.manifestRevision))
            .map(source=>({...source,origin:origin(id)}))),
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
        for(const [extensionId,entry] of opened){
          const activation=capture(extensionId);
          if(!activation||!await lifecycle.authorizes(activation)||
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
        const registration=opened.get(extensionId)?.surfaces.find(s=>s.id===surfaceId);
        if(!activation||!registration||!routeSelected(activation,surfaceId)||!await lifecycle.authorizes(activation)||
           !await options.authorizeSession(options.ownerActorId,options.workspaceId,sessionId)||!lifecycle.isCurrent(activation))return denied;
        if(binding.occurrence!==activation.selectionOccurrence||binding.epoch!==activation.epoch)return stale;
        if(request.method==='POST'&&(!expected||!sameExtensionActivation(activation,expected)))return stale;
        if(registration.nativeForm){
          if(request.tail!==''||(request.method==='POST'&&request.query.size))return denied;
          const form=formView(activation,surfaceId);
          if(!form)return denied;
          if(request.method==='GET'){
            const cursors=request.query.getAll('cursor');
            if(request.query.size!==cursors.length||cursors.length>1||(cursors.length===1&&!validNativeProjectionCursor(cursors[0])))return denied;
            if(!registration.nativeForm.readProjection){
              if(cursors.length)return denied;
              return {status:200,body:{activation,nativeForm:form.view}};
            }
            const cursor=cursors[0];
            let projection:NativeFormProjection|undefined;
            try {
              const page=await registration.nativeForm.readProjection({activation,sessionId,...(cursor===undefined?{}:{cursor})});
              if(page)projection=sanitizeProjection(page);
            } catch {return denied;}
            if(!projection||(cursor!==undefined&&projection.nextCursor===cursor)||!await lifecycle.authorizes(activation)||
              !await options.authorizeSession(options.ownerActorId,options.workspaceId,sessionId)||
              !lifecycle.isCurrent(activation)||formView(activation,surfaceId)?.generation!==form.generation)return denied;
            return {status:200,body:{activation,nativeForm:form.view,projection}};
          }
          const command=request.command;
          if(!command||typeof command!=='object'||Array.isArray(command))return denied;
          const input=command as Record<string,unknown>;
          if(Object.keys(input).length!==3||input.actionId!==form.actionId||!validExtensionKey(input.requestId)||
            !Object.hasOwn(input,'input'))return denied;
          const mount=current(extensionId);
          if(!mount||mount.generation!==form.generation||!lifecycle.isCurrent(activation))return stale;
          let open=true,called=false, receipt:NativeActionResult|undefined;
          const result=await registration.nativeForm.submit({
            activation,sessionId,actionId:form.actionId,requestId:input.requestId,input:input.input,
            async dispatch(context){
              if(!open||called)return {ok:false,code:'TORI_EXTENSION_ACTION_UNAVAILABLE',message:'Form already dispatched.'};
              called=true;
              const nativeRequest=Object.freeze({generation:form.generation,actionId:form.actionId,input:input.input});
              const scope=wrapSelectedFormWrite(context,{
                request:nativeRequest,release:activation.releaseVersion,occurrence:activation.selectionOccurrence,
                actorId:options.ownerActorId,workspaceId:options.workspaceId,sessionId,
                async authorizes(){
                  return open&&await lifecycle.authorizes(activation)&&
                    !!await options.authorizeSession(options.ownerActorId,options.workspaceId,sessionId)&&
                    lifecycle.isCurrent(activation)&&current(extensionId)===mount;
                },
              });
              return receipt=await mount.host.dispatch(nativeRequest,scope);
            },
          }).finally(()=>{open=false;});
          // Neither extension output nor native receipts are exposed to the form browser.
          if(result===receipt&&result.ok&&result.receipt?.actionId===form.actionId&&result.receipt.generation===form.generation&&
            result.receipt.releaseVersion===activation.releaseVersion&&result.receipt.runStatus==='completed'&&validExtensionKey(result.receipt.runId))return {status:200,body:{ok:true}};
          if(!result.ok&&result.code==='NATIVE_CONTRACT_REJECTED'){
            // Only pre-dispatch, declared-field validation text enters the browser response.
            const reported=called?undefined:result.fieldErrors;
            const fieldErrors=Object.fromEntries(form.fields.flatMap(({name})=>{
              const message=reported&&Object.hasOwn(reported,name)?reported[name]:undefined;
              return typeof message==='string'&&message.trim()?[[name,message]]:[];
            }));
            return {status:422,body:{ok:false,code:'CONTRACT_REJECTED',fieldErrors}};
          }
          return {status:409,body:{ok:false,code:'ACTION_UNAVAILABLE'}};
        }
        const result=await registration.handle({...request,activation,sessionId});
        if(!await lifecycle.authorizes(activation))return denied;
        if(request.method==='GET'&&request.tail===''&&result.status===200&&result.body&&typeof result.body==='object'&&!Array.isArray(result.body))
          return {...result,body:{...result.body,activation}};
        return result;
      },
      async deactivated(id:string){
        leases.delete(id);
        await opened.get(id)?.deactivated?.();
      },
      async reconcile(){for(const [id,entry] of opened)if(capture(id))await entry.reconcile?.();},
      async close(){await Promise.allSettled([...opened.values()].map(async entry=>await entry.close?.()));},
    };
  }catch(error){await Promise.allSettled([...opened.values()].map(async entry=>await entry.close?.()));throw error;}
}
