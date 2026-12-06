import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { openNativeFixture } from '../../src/host/native-fixture.ts';
import { startLocalWorkspaceServer } from '../../src/host/local-http.ts';
import { createWorkspacePorts } from '../../src/host/workspace-projection.ts';
import type { WorkspaceView } from '../../src/browser/port.ts';

test('same-origin browser contract sends a real VICT fixture turn and persists history by native session',async()=>{
  const varDir=join(process.cwd(),'var');
  mkdirSync(varDir,{recursive:true,mode:0o700});
  const directory=mkdtempSync(join(varDir,'connected-proof-'));
  const key=randomBytes(32);
  const native=await openNativeFixture({directory,vaultKey:key});
  key.fill(0);
  try{
    const server=await startLocalWorkspaceServer({assetsDir:join(varDir,'browser-build'),instructions:native.instructions,
      createWorkspacePort:createWorkspacePorts(native,{qualificationMode:'synthetic'})});
    try{
      const headers=await fetch(server.bootstrapUrl,{redirect:'manual'});
      assert.equal(headers.status,303);
      const cookie=headers.headers.getSetCookie()[0]?.split(';')[0];
      assert.ok(cookie);
      const url=server.origin+'/api/workspace';
      const read=async()=>{
        const result=await fetch(url,{headers:{Cookie:cookie}});
        assert.equal(result.status,200);
        return await result.json() as WorkspaceView;
      };
      const post=async(body:object)=>await fetch(url,{method:'POST',headers:{
        Cookie:cookie,Origin:server.origin,'Content-Type':'application/json',
      },body:JSON.stringify(body)});
      const settingsUrl=server.origin+'/api/environment/instructions';
      const writeSettings=(body:object,origin?:string)=>fetch(settingsUrl,{method:'POST',headers:{
        Cookie:cookie,'Content-Type':'application/json',...(origin?{Origin:origin}:{}),
      },body:JSON.stringify(body)});
      assert.equal((await fetch(settingsUrl)).status,401);
      assert.equal((await writeSettings({revision:0,instructions:'Private instruction.'})).status,403);
      assert.equal((await writeSettings({revision:0,instructions:'Private instruction.',credential:'never'},server.origin)).status,400);
      const written=await writeSettings({revision:0,instructions:'Private instruction.'},server.origin);
      assert.equal(written.status,200);
      assert.deepEqual(await written.json(),{revision:1,instructions:'Private instruction.'});
      assert.equal((await writeSettings({revision:0,instructions:'Stale edit.'},server.origin)).status,409);
      const currentSettings=await fetch(settingsUrl,{headers:{Cookie:cookie}});
      assert.equal(currentSettings.headers.get('cache-control'),'no-store');
      assert.deepEqual(await currentSettings.json(),{revision:1,instructions:'Private instruction.'});
      const original=await read();
      assert.doesNotMatch(JSON.stringify(original),/Private instruction/);
      assert.equal(original.qualificationMode,'synthetic');
      const sent=await post({action:'send',text:'Verify the native connected workspace.'});
      assert.equal(sent.status,200);
      let completed:WorkspaceView|undefined;
      const deadline=Date.now()+20_000;
      while(Date.now()<deadline){
        const current=await read();
        if(current.run?.phase!=='running'){completed=current;break;}
        await delay(25);
      }
      assert.equal(completed?.run?.phase,'completed');
      assert.deepEqual(completed?.messages.map(m=>m.role),['user','assistant']);
      assert.match(completed?.messages[1]?.text??'',/offline qualification fixture/);
      const other=original.sessions.find(s=>s.id!==original.sessionId);
      assert.ok(other);
      assert.equal((await post({action:'select-session',id:other.id})).status,200);
      const isolated=await read();
      assert.equal(isolated.sessionId,other.id);
      assert.deepEqual(isolated.messages,[]);
    }finally{await server.close();}
  }finally{await native.close();}
});
