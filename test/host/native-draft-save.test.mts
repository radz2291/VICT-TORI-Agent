import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdtempSync,mkdirSync,readdirSync,readFileSync,statSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,relative,resolve} from 'node:path';
import test from 'node:test';
import {openOwnerConfiguredNativeConversation} from '../../src/host/native-fixture.ts';
import {createWorkspacePorts} from '../../src/host/workspace-projection.ts';
import {startLocalWorkspaceServer} from '../../src/host/local-http.ts';

test('the installed native draft mutation admits only the owner revision, leaves Apply alone, and leaks no text into native evidence',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'tori-native-draft-'));
  const assetsDir=join(directory,'assets');
  mkdirSync(assetsDir);
  const vaultKey=randomBytes(32);
  let dispatches=0;
  const configuration={directory,vaultKey,modeId:'chat-only',sharedConversation:true,adapters:[{
    routeId:'draft-fixture',providerId:'offline-fixture',models:[{id:'unused'}],
    async probe(){dispatches++;throw Error('Unexpected model probe');},
    prepare(){dispatches++;throw Error('Unexpected model preparation');},
  }]};
  const canary='PRIVATE_NATIVE_DRAFT_'+randomUUID();
  let runtime=await openOwnerConfiguredNativeConversation(configuration);
  let server:Awaited<ReturnType<typeof startLocalWorkspaceServer>>|undefined;
  let cookie='',base='';
  async function serve(){
    server=await startLocalWorkspaceServer({assetsDir,instructions:runtime.instructions,agentInstructions:runtime.agentInstructions,
      inspectNative:runtime.inspectNative,createWorkspacePort:createWorkspacePorts(runtime,{installedConversation:runtime.installedConversation})});
    const auth=await fetch(server.bootstrapUrl,{redirect:'manual'});
    assert.equal(auth.status,303);
    cookie=auth.headers.getSetCookie()[0]!.split(';')[0]!;
    base=new URL(server.bootstrapUrl).origin;
  }
  function get(path:string){return fetch(base+path,{headers:{cookie}});}
  function post(path:string,value:unknown,opts:{origin?:string;authenticated?:boolean}={}){
    return fetch(base+path,{method:'POST',headers:{origin:opts.origin??base,'content-type':'application/json',
      ...(opts.authenticated===false?{}:{cookie})},body:JSON.stringify(value)});
  }
  const path=(id:string)=>'/api/environment/agents/'+id+'/instructions';
  const id='tori';
  const target=path(id);
  const inspect='/api/inspection/native';
  const other=path('tori.reviewer');
  try{
    await serve();
    const initial=await (await get(target)).json();
    assert.equal(initial.nativeDraft.plan.documentId,'tori.agent-draft');
    assert.equal(initial.nativeDraft.plan.revision,'1');
    const generation=initial.nativeDraft.generation;
    const first={agentId:id,generation,revision:initial.revision,instructions:'Previously applied text'};
    assert.equal((await post(target,first,{authenticated:false})).status,401);
    assert.equal((await post(target,first,{origin:'https://example.invalid'})).status,403);
    assert.equal((await post(target,{revision:initial.revision,instructions:'old bypass'})).status,400);
    assert.equal((await post('/api/environment/instructions',{revision:initial.revision,instructions:'old global bypass'})).status,404);
    assert.equal((await post(other,first)).status,400);
    assert.equal((await post(path('tori.custom.unknown'),{...first,agentId:'tori.custom.unknown'})).status,404);
    assert.equal((await post(target,{...first,generation:'not-selected'})).status,409);
    assert.equal((await post(target,{...first,instructions:'a\0b'})).status,400);
    assert.deepEqual(await (await get(target)).json(),initial);
    const saved=await (await post(target,first)).json();
    assert.equal(saved.revision,initial.revision+1);
    assert.equal(saved.appliedInstructionsRevision,undefined);
    const applied=await (await post(target+'/apply',{revision:saved.revision})).json();
    assert.equal(applied.appliedInstructionsRevision,applied.revision);
    const change={...first,revision:applied.revision,instructions:canary};
    const reply=await post(target,change);
    assert.equal(reply.status,200);
    const second=await reply.json();
    assert.equal(second.revision,applied.revision+1);
    assert.equal(second.appliedInstructionsRevision,applied.revision);
    assert.deepEqual(Object.keys(second.receipt).sort(),['actionId','effect','generation','releaseVersion']);
    assert.deepEqual({action:second.receipt.actionId,effect:second.receipt.effect,generation:second.receipt.generation},
      {action:'tori.agent-draft.save',effect:'acknowledged',generation});
    assert.doesNotMatch(JSON.stringify(second.receipt),/PRIVATE_NATIVE_DRAFT/);
    assert.equal((await post(target,{...change,instructions:'must not overwrite'})).status,409);
    assert.equal((await (await get(target)).json()).instructions,canary);
    assert.equal((await (await get(other)).json()).instructions,'');
    assert.equal((await runtime.agentInstructions!(id).readAppliedInstructions(applied.revision)).text,first.instructions);

    const inspectionResponse=await get(inspect);
    assert.equal(inspectionResponse.status,200);
    const raw=await inspectionResponse.text();
    assert.doesNotMatch(raw,/PRIVATE_NATIVE_DRAFT|Previously applied text/);
    const inspection=JSON.parse(raw);
    for(const operation of ['rename','archive','restore']){
      const chat=inspection.chatActionTraces?.[operation];
      assert.equal(chat?.state,'available','chat action must be source-matched on the same installed release');
      assert.equal(chat.source.generation,second.receipt.generation);
      assert.equal(chat.source.releaseVersion,second.receipt.releaseVersion);
      const action=chat.details.find((item:any)=>item.kind==='action'&&item.localId==='tori.chat.'+operation);
      const resource=chat.nodes.find((item:any)=>item.kind==='resource'&&item.localId==='tori.workspace.chat');
      assert.equal(action?.source.state,'matched');
      assert.equal(action?.source.span.file,'declarations/chat-management.yaml');
      assert.ok(resource);
      assert.ok(chat.edges.some((edge:any)=>edge.kind==='writes'&&edge.from===action.key&&edge.to===resource.key&&
        edge.sources.some((source:string)=>source.includes('native-binding'))));
    }
    const trace=inspection.draftSaveTrace;
    assert.equal(trace.state,'available');
    assert.equal(trace.source.applicationVersion??trace.source.appVersion,inspection.selection.appVersion);
    assert.equal(trace.source.generation,second.receipt.generation);
    assert.equal(trace.source.releaseVersion,second.receipt.releaseVersion);
    assert.ok(trace.details.some((item:any)=>item.kind==='node'&&item.localId==='save'&&
      item.source.state==='matched'&&item.source.span.file==='declarations/agent-draft.yaml'));
    const action=trace.nodes.find((item:any)=>item.kind==='action'&&item.localId==='tori.agent-draft.save');
    const resource=trace.nodes.find((item:any)=>item.kind==='resource'&&item.localId==='tori.agent-draft');
    assert.ok(action&&resource);
    assert.ok(trace.edges.some((edge:any)=>edge.kind==='invokes'&&edge.from===trace.start&&edge.to===action.key));
    assert.ok(trace.edges.some((edge:any)=>edge.kind==='writes'&&edge.from===action.key&&edge.to===resource.key&&
      edge.sources.some((source:string)=>source.includes('native-binding'))));
    await server!.close();server=undefined;
    await runtime.close();
    let domainFound=false;
    for(const file of readdirSync(directory,{recursive:true,encoding:'utf8'})){
      const absolute=join(directory,file);
      if(!statSync(absolute).isFile())continue;
      const bytes=readFileSync(absolute);
      const found=bytes.includes(Buffer.from(canary,'utf8'))||bytes.includes(Buffer.from(canary,'utf16le'));
      if(file==='settings.sqlite'){domainFound=found;continue;}
      assert.equal(found,false,'Private draft leaked outside settings.sqlite: '+file);
    }
    assert.equal(domainFound,true,'Private draft stays in the existing app-owned settings store');
    runtime=await openOwnerConfiguredNativeConversation(configuration);
    await serve();
    const restarted=await (await get(target)).json();
    assert.equal(restarted.instructions,canary);
    assert.equal(restarted.revision,second.revision);
    assert.equal(restarted.appliedInstructionsRevision,applied.revision);
    assert.equal((await runtime.agentInstructions!(id).readAppliedInstructions(applied.revision)).text,first.instructions);
    assert.equal(dispatches,0);
  }finally{
    await server?.close();
    await runtime.close();
    vaultKey.fill(0);
    if(/^tori-native-draft-[a-z0-9]+$/i.test(relative(resolve(tmpdir()),resolve(directory))))
      await rm(directory,{recursive:true,force:true}).catch(error=>{
        if(process.platform!=='win32'||!['EPERM','EBUSY'].includes(error?.code))throw error;
      });
  }
});
