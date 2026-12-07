import assert from 'node:assert/strict';
import test from 'node:test';
import { createProviderConnectionsPort, type ProviderConnectionAction } from '../../src/browser/provider-connections-port.ts';

test('provider settings uses only the closed authenticated settings API', async t => {
  let status = 404;
  let disconnects = 0;
  const posts: unknown[] = [];
  const view = {revision:4,connections:[],routes:[],modes:[]};
  t.mock.method(globalThis,'fetch',async (url: string, init: RequestInit) => {
    assert.equal(url,'/api/environment/connections');
    assert.equal(init.credentials,'same-origin');
    assert.equal(init.cache,'no-store');
    assert.equal(init.redirect,'error');
    if (init.method === 'POST') {
      posts.push(JSON.parse(String(init.body)));
      return Response.json({view, ...(status === 200 ? {check:'passed'} : {})},{status});
    }
    return Response.json(view,{status});
  });
  const port = createProviderConnectionsPort(() => disconnects++);
  assert.equal(await port.read(),undefined);
  status=200;
  assert.deepEqual(await port.read(),view);
  const actions: ProviderConnectionAction[] = [
    {action:'add',label:'Fixture',routeId:'route',modelIds:['model'],secret:'synthetic-fixture-only'},
    {action:'test',connectionId:'conn',modelId:'model'},
    {action:'set-enabled',connectionId:'conn',enabled:false},
    {action:'set-models',connectionId:'conn',modelIds:['model']},
    {action:'rotate',connectionId:'conn',secret:'synthetic-replacement-only'},
    {action:'remove',connectionId:'conn'},
    {action:'set-default',selection:{connectionId:'conn',modelId:'model',modeId:'mode',tools:[{capabilityId:'tool',capabilityRevision:'1'}],thinking:'high'}},
  ];
  for (const action of actions) {
    const result = await port.mutate(4,{...action,unexpected:'not part of the wire'} as ProviderConnectionAction);
    assert.deepEqual(result.view,view);
  }
  assert.deepEqual(posts,actions.map(action => ({...action,revision:4})));
  status=409;
  await assert.rejects(port.mutate(3,actions[0]),/Provider settings changed/);
  status=401;
  await assert.rejects(port.read(),/Provider settings unavailable/);
  assert.equal(disconnects,1);
});
