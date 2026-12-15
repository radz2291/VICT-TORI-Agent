import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createWorkingMemoryPort} from '../../src/browser/working-memory-port.ts';
import {automaticMemoryUnavailable} from '../../src/shared/automatic-memory-status.ts';

test('an older or malformed host projection cannot enable automatic memory or hide the manual note',async t=>{
  const note={agentId:'tori',enabled:true,text:'Fictional manual note',revision:'e'.repeat(64)};
  let response:unknown=note;
  t.mock.method(globalThis,'fetch',async()=>Response.json(response));
  const port=createWorkingMemoryPort(()=>assert.fail('unexpected disconnect'));
  assert.deepEqual(await port.read('session'),note);
  response={...note,automaticMemory:{...automaticMemoryUnavailable,observer:'available',leakedSecret:'bogus'}};
  assert.deepEqual(await port.read('session'),note);
  response={...note,automaticMemory:automaticMemoryUnavailable};
  const view=await port.read('session');
  assert.deepEqual(view,{...note,automaticMemory:automaticMemoryUnavailable});
  assert.ok(Object.isFrozen(view.automaticMemory));
});
