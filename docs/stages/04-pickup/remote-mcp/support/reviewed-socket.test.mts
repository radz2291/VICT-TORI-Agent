import test from 'node:test';
import assert from 'node:assert/strict';
import {openReviewedSocketPlan} from './reviewed-socket.mts';

test('reviewed resolution plans deny scope/DNS drift and cannot redial or redirect',async()=>{
  // Public-format sentinels. Resolver is a pure in-memory test stub; no addresses are contacted.
  const approved=['8.8.4.4','9.9.9.9'];
  const exact={namespace:'fictional-mcp',serverName:'fictional-peer',serverVersion:'1.0.0',tool:'status',
    inputHash:'sha256:'+'a'.repeat(64),outputHash:'sha256:'+'b'.repeat(64),authVersion:'synthetic-fixture@3',
    host:'review-fixture.invalid',port:443,path:'/mcp',resolvedAddresses:approved};
  let calls=0,next:readonly string[]=approved;
  const admission=openReviewedSocketPlan(exact,async name=>{assert.equal(name,exact.host);calls++;return next;});
  const fail=/TORI_MCP_REVIEWED_SOCKET_REFUSED/;
  for(const url of ['http://review-fixture.invalid/mcp','https://review-fixture.invalid:443/mcp','https://review-fixture.invalid/mcp?secret=1',
    'https://review-fixture.invalid/mcp/other','https://other.invalid/mcp','https://127.0.0.1/mcp',new URL(admission.exactUrl)])
    await assert.rejects(admission.plan(url),fail);
  assert.equal(calls,0);
  const dial=await admission.plan(admission.exactUrl);
  assert.equal(dial.hostname,approved[0]);assert.equal(dial.servername,exact.host);
  assert.equal(dial.hostHeader,exact.host);assert.equal(dial.rejectUnauthorized,true);assert.equal(dial.agent,false);
  dial.lookup(exact.host,{},error=>assert.match(error.message,/UNEXPECTED_DNS/));
  for(const value of ['0.0.0.1','10.1.2.3','100.100.100.200','127.0.0.1','169.254.169.254','172.16.0.1','192.168.0.2',
    '198.19.1.2','224.0.0.1','240.1.2.3','::1','::ffff:127.0.0.1','9.9.9.10','100.010.1.2']){
    next=[approved[0],value];await assert.rejects(admission.plan(admission.exactUrl),fail);
  }
  for(const list of [[],[approved[1]],[approved[0],approved[0]],[...approved,'8.8.8.8']]){
    next=list;await assert.rejects(admission.plan(admission.exactUrl),fail);
  }
  next=[...approved].reverse();
  assert.equal((await admission.plan(admission.exactUrl)).hostname,dial.hostname);
  assert.throws(()=>admission.checkResponse(307,'https://review-fixture.invalid/mcp',undefined),fail);
  assert.throws(()=>admission.checkResponse(200,undefined,'synthetic-should-not-leak'),fail);
  assert.throws(()=>admission.checkResponse(200,'/elsewhere',undefined),fail);
  admission.checkResponse(200,undefined,undefined);
  for(const value of [{...exact,resolvedAddresses:['169.254.169.254']},{...exact,url:admission.exactUrl},
    {...exact,host:'service.localhost'},{...exact,port:80},{...exact,path:'/mcp/../../'},{...exact,authVersion:'unversioned'}]){
    assert.throws(()=>openReviewedSocketPlan(value,async()=>approved),fail);
  }
  console.log(JSON.stringify({policyOnly:true,dnsResolver:'in-memory',networkRequests:0,exactOrigin:true,rebindDenied:true,mixedPrivateDenied:true,redirectDenied:true,cookieDenied:true,ipv6Held:true}));
});
