import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openMcpFixtureCatalog} from '../../src/host/mcp-fixture-catalog.ts';

const fixed=Object.freeze([
  {connectionId:'fixture-local-process',title:'Same display name',probe:'stdio'},
  {connectionId:'fixture-local-loopback',title:'Same display name',probe:'loopback'},
] as const);
test('trusted descriptors form isolated durable namespaces; only explicit exact test opens its probe',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'review-catalog-test-'));
  const path=join(dir,'catalog.sqlite'),scope={workspace:'synth',release:'test-release',occurrence:1,epoch:0};
  let scopeNow=scope,now=1000,db=new DatabaseSync(path),owner=true;
  const calls:string[]=[];
  let hold:Readonly<{entered:()=>void;resume:Promise<void>}>|undefined;
  const options={packIdentity:'sha256:'+'a'.repeat(64),currentScope:()=>scopeNow,now:()=>now,
    async probe(transport:'stdio'|'loopback'){
      calls.push(transport);
      if(hold){const call=hold;hold=undefined;call.entered();await call.resume;}
      return {transport,tool:'status',protocolVersion:'2026-07-28',marker:'fixture-only'};
    }};
  let catalog=openMcpFixtureCatalog(db,scope.workspace,fixed,options);
  const [a,b]=fixed.map(row=>row.connectionId);
  const entry=(id:string)=>catalog.read().entries.find(row=>row.descriptor.namespace===id)!;
  const run=(kind:string,connectionId:string,expectedRevision:number)=>catalog.command({kind,connectionId,expectedRevision},()=>owner);
  const approve=(connectionId:string,candidateId:string)=>catalog.command({kind:'approve',connectionId,candidateId},()=>owner);
  try{
    assert.equal(catalog.read().entries.length,2);
    assert.equal(entry(a).descriptor.title,entry(b).descriptor.title);
    assert.notEqual(entry(a).descriptor.tool.id,entry(b).descriptor.tool.id);
    assert.notEqual(entry(a).fingerprint,entry(b).fingerprint);
    assert.equal(entry(a).descriptor.credentialRevision,'none@1');
    assert.equal(entry(a).descriptor.tool.inputSchema.additionalProperties,false);
    await assert.rejects(catalog.command({kind:'prepare',connectionId:a,expectedRevision:0,url:'https://not-allowed.invalid'},()=>true),/INVALID/);
    await assert.rejects(run('prepare','unknown',0),/DENIED/);
    await assert.rejects(run('test',a,0),/STALE/);
    await run('prepare',a,0);const a1=entry(a).pending!;
    await run('prepare',b,0);const b1=entry(b).pending!;
    assert.deepEqual(calls,[]);
    await assert.rejects(approve(a,b1.id),/STALE/);
    owner=false;await assert.rejects(approve(a,a1.id),/DENIED/);owner=true;
    await approve(a,a1.id);await approve(b,b1.id);
    await assert.rejects(approve(a,a1.id),/STALE/);
    assert.deepEqual(calls,[]);
    await run('test',b,1);
    assert.equal(entry(b).receipt?.kind,'connection-test');
    assert.equal(entry(b).receipt?.revision,1);
    const saved=entry(b).receipt;
    const entered=Promise.withResolvers<void>(),resume=Promise.withResolvers<void>();
    hold={entered:entered.resolve,resume:resume.promise};
    const pending=run('test',a,1);
    await entered.promise;
    await assert.rejects(run('test',a,1),/BUSY/);
    await run('disconnect',a,1);
    resume.resolve();
    await assert.rejects(pending,/STALE/);
    assert.equal(entry(a).state,'disconnected');assert.equal(entry(a).receipt,undefined);
    assert.deepEqual(entry(b).receipt,saved);
    await assert.rejects(run('test',a,1),/STALE/);
    assert.deepEqual(calls,['loopback','stdio']);
    db.close();db=new DatabaseSync(path);catalog=openMcpFixtureCatalog(db,scope.workspace,fixed,options);
    assert.equal(entry(a).revision,2);assert.equal(entry(a).state,'disconnected');
    assert.deepEqual(entry(b).receipt,saved);
    scopeNow={...scope,epoch:1};
    assert.equal(entry(b).state,'unavailable');
    await assert.rejects(run('test',b,1),/STALE/);
    scopeNow=scope;
    await run('prepare',a,2);
    const expired=entry(a).pending!;now=expired.expiresAt;
    await assert.rejects(approve(a,expired.id),/STALE/);
    assert.equal(entry(a).state,'disconnected');
    assert.deepEqual(calls,['loopback','stdio']);
    console.log(JSON.stringify({settingsLedger:true,independentNamespaces:true,noAutomaticConnection:true,unknownTargetDenied:true,
      arbitraryEndpointDenied:true,wrongCandidateDenied:true,revokedDuringProbeNoReceipt:true,otherReceiptRetained:true,
      coldRevisionAndReceipt:true,epochAndExpiredDenied:true,realMcp:false,nativeToolReceipts:0}));
  }finally{db.close();await rm(dir,{recursive:true,force:true});}
});
