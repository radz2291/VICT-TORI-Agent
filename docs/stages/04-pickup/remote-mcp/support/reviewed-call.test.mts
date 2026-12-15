import test from 'node:test';
import assert from 'node:assert/strict';
import {openReviewedSocketPlan} from './reviewed-socket.mts';
import {openReviewedFixtureDispatcher} from './reviewed-call.mts';

test('bound reviewed dispatcher independently fences resolution, specific grant and result identity',async()=>{
  const approved=['8.8.4.4'];
  const policyValue={namespace:'fictional-mcp',serverName:'fictional-peer',serverVersion:'1.0.0',tool:'status',
    inputHash:'sha256:'+'a'.repeat(64),outputHash:'sha256:'+'b'.repeat(64),authVersion:'synthetic-fixture@3',
    host:'review-fixture.invalid',port:443,path:'/mcp',resolvedAddresses:approved};
  let resolve=async()=>approved;
  const policy=openReviewedSocketPlan(policyValue,()=>resolve());
  const initial={workspace:'fictional',release:'reviewed',occurrence:1,epoch:1,connectionRevision:1,grantRevision:1,
    toolRevision:'exact-tool-revision',profileId:'tori',connection:policy.reviewed};
  let state:typeof initial|undefined=initial;
  const subject=Object.freeze({});
  const observation={protocol:'2026-07-28',name:policyValue.serverName,version:policyValue.serverVersion,tool:policyValue.tool,
    inputHash:policyValue.inputHash,outputHash:policyValue.outputHash,result:{marker:'fixture-only'}};
  let calls=0,transport:()=>Promise<unknown>=async()=>observation;
  const dispatch=openReviewedFixtureDispatcher(policy,{current:candidate=>candidate===subject?state:undefined,
    async readRegistered(plan,registered){assert.equal(registered,policy.reviewed);assert.equal(plan.hostname,approved[0]);calls++;return transport();}});
  const go=(who=subject,args:unknown={id:'sample'})=>dispatch.read(who,{toolRevision:initial.toolRevision},args);
  const fail=/^Error: TORI_MCP_REVIEWED_READ_REFUSED$/;
  await assert.rejects(go({}),fail);
  await assert.rejects(go(subject,{id:'sample',url:'https://outside.invalid'}),fail);
  state={...initial,connection:{...policy.reviewed,authVersion:'synthetic-fixture@4'}};
  await assert.rejects(go(),fail);
  state=initial;
  resolve=async()=>['127.0.0.1'];
  await assert.rejects(go(),fail);
  resolve=async()=>approved;
  const dns=Promise.withResolvers<string[]>();
  resolve=()=>dns.promise;
  const duringDns=go();
  state={...initial,grantRevision:2};
  dns.resolve(approved);
  await assert.rejects(duringDns,fail);
  assert.equal(calls,0);
  resolve=async()=>approved;state=initial;
  assert.deepEqual(await go(),{marker:'fixture-only'});
  transport=async()=>({...observation,version:'9.0.0'});await assert.rejects(go(),fail);
  transport=async()=>({...observation,outputHash:policyValue.inputHash});await assert.rejects(go(),fail);
  transport=async()=>({...observation,result:{...observation.result,credential:'secret-marker'}});await assert.rejects(go(),fail);
  transport=async()=>{throw Error('secret-marker');};await assert.rejects(go(),fail);
  const entered=Promise.withResolvers(),held=Promise.withResolvers();
  transport=()=>{entered.resolve();return held.promise;};
  const pending=go();
  await entered.promise;
  state={...initial,epoch:2,connectionRevision:2};
  held.resolve(observation);
  await assert.rejects(pending,fail);
  assert.equal(calls,6);
  console.log(JSON.stringify({dispatcher:true,issuedSubjectFixture:true,wrongAuthVersionDenied:true,staleBeforeDial:true,lateReleaseDenied:true,peerAndSchemaDriftDenied:true,credentialProjectionDenied:true,nativeReceipts:0,networkRequests:0}));
});
