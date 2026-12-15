import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createStage02HttpPort,stage02Endpoint} from '../../src/browser/stage02-port.ts';

test('reviewed MCP Settings uses the existing exact nonce request and ignores unqualified previews',async(t)=>{
  let disconnects=0,status=200;
  const port=createStage02HttpPort(()=>{disconnects++;});
  const stable={revision:9,entries:[],activity:[]};
  const view={revision:0,pending:{target:'a',revision:1,occurrence:2,release:'reviewed-native-release',
    fingerprint:'sha256:'+'a'.repeat(64),nonce:'424f67b2-178c-4fd3-ae98-937ce50da314',expiresAt:200000,
    descriptor:{transport:'stdio',protocol:'2026-07-28',tool:'status',contract:'sample-marker@1'}}};
  let payload:unknown=stable;
  const requests:unknown[]=[];
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    assert.equal(url,stage02Endpoint);assert.equal(init?.credentials,'same-origin');assert.equal(init?.redirect,'error');
    requests.push(init?.body?JSON.parse(String(init.body)):null);
    return new Response(JSON.stringify(payload),{status});
  });
  assert.equal((await port.read()).reviewedMcp,undefined);
  payload={...stable,reviewedMcp:{...view,pending:{...view.pending,descriptor:{...view.pending.descriptor,transport:'loopback'}}}};
  assert.equal((await port.read()).reviewedMcp,undefined,'transport must match the fixed reviewed target');
  payload={...stable,reviewedMcp:view};
  const ready=await port.reviewMcpConnection!({kind:'prepare-reviewed-mcp',expectedRevision:0,target:'a'});
  assert.equal(ready.reviewedMcp?.pending?.nonce,view.pending.nonce);
  status=409;
  await assert.rejects(port.reviewMcpConnection!({kind:'approve-reviewed-mcp',candidateId:view.pending.nonce}),
    (err:unknown)=>err instanceof Error&&'code' in err&&err.code==='STALE');
  status=401;
  await assert.rejects(port.read());
  assert.equal(disconnects,1);
  assert.deepEqual(requests,[null,null,{kind:'prepare-reviewed-mcp',expectedRevision:0,target:'a'},
    {kind:'approve-reviewed-mcp',candidateId:view.pending.nonce},null]);
});
