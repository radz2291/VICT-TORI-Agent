import test from 'node:test';
import assert from 'node:assert/strict';
import {selectedFormWrite,wrapSelectedFormWrite} from '../../src/host/stage04-form-write.ts';

test('a selected form token is private, single-dispatch and exact through repeated native authority checks',async()=>{
  const request={actionId:'fictional.action',generation:'fictional:7',input:{note:'Fictional note'}};
  const context={opaque:'extension-adapter-context'};
  const identity={release:'fictional-release',occurrence:3,actorId:'fictional-owner'};
  let allowed=true;
  const token=wrapSelectedFormWrite(context,{request,...identity,workspaceId:'fictional-workspace',sessionId:'fictional-session',
    async authorizes(){return allowed;}});
  assert.equal(selectedFormWrite({...token}),undefined);
  assert.equal(selectedFormWrite({request,...identity}),undefined);
  const take=selectedFormWrite(token);
  assert.ok(take);
  assert.equal(take({...request}),undefined);
  assert.equal(take({...request,generation:'past:6'}),undefined);
  const scope=take(request);
  assert.ok(scope);
  assert.equal(scope.context,context);
  assert.equal(take(request),undefined);
  assert.equal(await scope.authorizes(request,{...identity,actorId:'other-owner'}),false);
  assert.equal(await scope.authorizes(request,{...identity,occurrence:2}),false);
  assert.equal(await scope.authorizes(request,identity),true);
  assert.equal(await scope.authorizes(request,identity),true);
  request.input.note='Edited after form composition';
  assert.equal(await scope.authorizes(request,identity),false);
  request.input.note='Fictional note';
  allowed=false;
  assert.equal(await scope.authorizes(request,identity),false);
  allowed=true;
  scope.close();
  assert.equal(await scope.authorizes(request,identity),false);
});
