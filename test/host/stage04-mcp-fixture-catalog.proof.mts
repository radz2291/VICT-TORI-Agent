import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomBytes} from 'node:crypto';
import {mkdtemp,mkdir,rm,realpath,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {setTimeout as delay} from 'node:timers/promises';
import {startStandardLocalHost} from '../../src/host/standard-local-host.ts';

test('ordinary authenticated fixture catalog uses separate reviewed namespaces and drops a disconnected real probe',async t=>{
  const root=await mkdtemp(join(await realpath(tmpdir()),'tori-mcp-catalog-'));
  const workspaceDirectory=join(root,'workspace'),assetsDirectory=join(root,'assets'),vaultKeyFile=join(root,'fictional.key');
  await mkdir(workspaceDirectory,{mode:0o700});await mkdir(assetsDirectory);
  await writeFile(vaultKeyFile,randomBytes(32),{mode:0o600});
  await writeFile(join(assetsDirectory,'index.html'),'<title>Local fixture review</title>');
  const nativeFetch=globalThis.fetch;
  let httpCalls=0,failProbe=false;
  let held:{entered:()=>void;resume:Promise<void>}|undefined;
  t.mock.method(globalThis,'fetch',async(input,init)=>{
    const url=new URL(input instanceof Request?input.url:String(input));
    assert.equal(url.protocol,'http:');assert.equal(url.hostname,'127.0.0.1','no external connections permitted');
    if(url.pathname==='/mcp'){
      const req=new Request(input,init);
      if(req.method==='POST'&&(await req.clone().json()).method==='tools/call'){
        httpCalls++;
        if(failProbe)throw Error('UNPUBLISHED_FIXTURE_DIAGNOSTIC_SENTINEL');
        if(held){
          const barrier=held;held=undefined;
          const actual=await nativeFetch(input,init);assert.equal(actual.status,200);
          barrier.entered();await barrier.resume;return actual;
        }
      }
    }
    return nativeFetch(input,init);
  });
  const args={settings:{workspaceDirectory,assetsDirectory,vaultKeyFile}};
  let host:Awaited<ReturnType<typeof startStandardLocalHost>>|undefined;
  let origin:string,cookie:string;
  const endpoint='/api/environment/extensions',a='fixture-local-process',b='fixture-local-loopback';
  async function open(){
    host=await startStandardLocalHost(args);origin=host.server.origin;
    const boot=await fetch(host.server.bootstrapUrl,{redirect:'manual'});assert.equal(boot.status,303);
    cookie=boot.headers.getSetCookie()[0].split(';')[0];
  }
  const request=(path:string,body?:unknown,auth=true,requestOrigin=origin)=>fetch(origin+path,{
    headers:{origin:requestOrigin,...(auth?{cookie}:{}),'content-type':'application/json'},
    ...(body?{method:'POST',body:JSON.stringify(body)}:{})});
  const ok=async(path:string,body?:unknown)=>{
    const r=await request(path,body),value=await r.json();assert(r.ok,JSON.stringify({path,status:r.status,value}));return value;
  };
  const envelope=(operation:unknown)=>({kind:'mcp-fixture-catalog',operation});
  const command=async(operation:unknown)=>(await ok(endpoint,envelope(operation))).mcpFixtureCatalog;
  const entry=async(key:string)=>(await ok(endpoint)).mcpFixtureCatalog.entries.find(row=>row.descriptor.namespace===key);
  try{
    await open();
    const start=await ok(endpoint);
    assert.deepEqual(start.mcpFixtureCatalog.entries,[]);
    let stage=await ok(endpoint,{kind:'prepare',action:'enable',extensionId:'tori.mcp-fictional-reviewed-pilot',expectedRevision:start.revision});
    stage=await ok(endpoint,{kind:'approve',candidateId:stage.candidate.id,expectedRevision:stage.revision});
    assert.equal(stage.mcpFixtureCatalog.entries.length,2);
    const [pa,pb]=[await entry(a),await entry(b)];
    assert.notEqual(pa.fingerprint,pb.fingerprint);assert.notEqual(pa.descriptor.tool.id,pb.descriptor.tool.id);
    assert.equal(pa.descriptor.credentialRevision,'none@1');assert.equal(pb.descriptor.tool.inputSchema.additionalProperties,false);
    assert.equal((await request(endpoint,envelope({kind:'prepare',connectionId:b,expectedRevision:0,url:'https://outside.invalid'}))).status,400);
    assert.equal((await request(endpoint,envelope({kind:'test',connectionId:b,expectedRevision:0}))).status,409);
    await command({kind:'prepare',connectionId:a,expectedRevision:0});
    await command({kind:'prepare',connectionId:b,expectedRevision:0});
    const ap=(await entry(a)).pending,bp=(await entry(b)).pending;
    const bApprove=envelope({kind:'approve',connectionId:b,candidateId:bp.id});
    assert.equal((await request(endpoint,bApprove,false)).status,401);
    assert.equal((await request(endpoint,bApprove,true,'http://fixture.invalid')).status,403);
    assert.equal((await request(endpoint,envelope({kind:'approve',connectionId:a,candidateId:bp.id}))).status,409);
    await command({kind:'approve',connectionId:a,candidateId:ap.id});
    await command({kind:'approve',connectionId:b,candidateId:bp.id});
    assert.equal(httpCalls,0,'listing/drafting/approval must not open a connection');
    assert.equal((await entry(a)).receipt,undefined);assert.equal((await entry(b)).receipt,undefined);
    await command({kind:'test',connectionId:a,expectedRevision:1});
    const saved=(await entry(a)).receipt;
    assert.equal(saved.kind,'connection-test');assert.equal(saved.connectionId,a);assert.equal(saved.protocol,'2026-07-28');
    failProbe=true;
    const failed=await request(endpoint,envelope({kind:'test',connectionId:b,expectedRevision:1}));
    failProbe=false;
    assert.equal(failed.status,503);
    assert.deepEqual(await failed.json(),{error:'UNAVAILABLE'});
    assert.equal((await entry(b)).receipt,undefined);
    const entered=Promise.withResolvers<void>(),resume=Promise.withResolvers<void>();
    held={entered:entered.resolve,resume:resume.promise};
    const pending=request(endpoint,envelope({kind:'test',connectionId:b,expectedRevision:1}));
    try{
      await Promise.race([entered.promise,delay(5000,undefined,{ref:false}).then(()=>assert.fail('real loopback probe did not reach response'))]);
      await command({kind:'disconnect',connectionId:b,expectedRevision:1});
    }finally{resume.resolve();}
    assert.equal((await pending).status,409);
    assert.equal(httpCalls,2);assert.equal((await entry(b)).state,'disconnected');assert.equal((await entry(b)).receipt,undefined);
    assert.deepEqual((await entry(a)).receipt,saved);
    assert.equal((await request(endpoint,envelope({kind:'test',connectionId:b,expectedRevision:1}))).status,409);
    const tools=await ok('/api/environment/tools');
    assert(!tools.tools.some(row=>row.id.startsWith('fixture-local-')),'diagnostics are not model-facing tools');
    await host.close();host=undefined;await open();
    assert.deepEqual((await entry(a)).receipt,saved);assert.equal((await entry(b)).revision,2);
    await command({kind:'prepare',connectionId:b,expectedRevision:2});
    const beforeDisable=(await entry(b)).pending.id;
    let state=await ok(endpoint);
    state=await ok(endpoint,{kind:'disable',extensionId:'tori.mcp-fictional-reviewed-pilot',expectedRevision:state.revision});
    assert.deepEqual(state.mcpFixtureCatalog.entries,[]);
    assert.equal((await request(endpoint,envelope({kind:'approve',connectionId:b,candidateId:beforeDisable}))).status,403);
    state=await ok(endpoint,{kind:'reenable',extensionId:'tori.mcp-fictional-reviewed-pilot',expectedRevision:state.revision});
    assert.equal((await entry(b)).pending,undefined);
    assert.equal((await request(endpoint,envelope({kind:'approve',connectionId:b,candidateId:beforeDisable}))).status,409);
    await command({kind:'prepare',connectionId:b,expectedRevision:2});
    const beforeRemove=(await entry(b)).pending.id;
    state=await ok(endpoint,{kind:'prepare',action:'remove',extensionId:'tori.mcp-fictional-reviewed-pilot',expectedRevision:state.revision});
    state=await ok(endpoint,{kind:'approve',candidateId:state.candidate.id,expectedRevision:state.revision});
    assert.deepEqual(state.mcpFixtureCatalog.entries,[]);
    assert.equal((await request(endpoint,envelope({kind:'approve',connectionId:b,candidateId:beforeRemove}))).status,403);
    console.log(JSON.stringify({ordinaryAuthenticatedSettings:true,approvedIndependentNamespaces:2,realStdioDiagnosticReceipt:true,
      realLoopbackResponseHeld:true,disconnectDroppedReceipt:true,otherReceiptSurvived:true,coldState:true,
      sanitizedProbeFailure:true,disableAndRemoveInvalidatePending:true,rawToolsExposed:false,nativeToolReceipts:0,externalNetwork:false}));
  }finally{await host?.close();await rm(root,{recursive:true,force:true});}
});
