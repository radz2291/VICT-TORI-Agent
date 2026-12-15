import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdtemp,mkdir,writeFile,rm,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {test} from 'node:test';
import {startStandardLocalHost} from '../../src/host/standard-local-host.ts';

test('ordinary authenticated owner sees automation unavailable; unauthorized actions never alter local note or invoke anything',async t=>{
  const d=await mkdtemp(join(await realpath(tmpdir()),'tori-auto-memory-off-'));
  const workspaceDirectory=join(d,'workspace'),assetsDirectory=join(d,'assets'),vaultKeyFile=join(d,'synthetic.key');
  await mkdir(workspaceDirectory,{mode:0o700});
  await mkdir(assetsDirectory);
  await writeFile(join(assetsDirectory,'index.html'),'<title>Fictional owner Settings proof</title>');
  await writeFile(vaultKeyFile,randomBytes(32),{mode:0o600});
  const settings={workspaceDirectory,assetsDirectory,vaultKeyFile};
  const fetchLocal=globalThis.fetch;
  t.mock.method(globalThis,'fetch',(request,init)=>{
    assert.equal(new URL(request instanceof Request?request.url:String(request)).hostname,'127.0.0.1','no provider traffic permitted');
    return fetchLocal(request,init);
  });
  let host:Awaited<ReturnType<typeof startStandardLocalHost>>|undefined;
  let cookie='';
  const path='/api/environment/working-memory';
  const expected={schema:'tori.automatic-memory-status@1',observer:'unavailable',reflector:'unavailable',
    semanticRecall:'unavailable',reason:'local-memory-authority-not-qualified'};
  const qualifiedOpen=async()=>{
    host=await startStandardLocalHost({settings});
    const b=await fetch(host.server.bootstrapUrl,{redirect:'manual'});
    assert.equal(b.status,303);
    cookie=b.headers.getSetCookie()[0]!.split(';')[0]!;
  };
  const get=(suffix:string,headers?:Record<string,string>)=>fetch(host!.server.origin+suffix,{headers:{cookie,...headers}});
  const post=(suffix:string,body:unknown,headers?:Record<string,string>)=>fetch(host!.server.origin+suffix,{
    method:'POST',headers:{origin:host!.server.origin,cookie,'content-type':'application/json',...headers},body:JSON.stringify(body),
  });
  const view=(id:string)=>path+'?'+new URLSearchParams({sessionId:id});
  const ok=async(response:Response)=>{
    assert.equal(response.status,200,await response.clone().text());
    return response.json();
  };
  try{
    await qualifiedOpen();
    const current=(await ok(await get('/api/workspace'))).sessionId;
    assert.ok(current);
    assert.equal((await get(view(current),{cookie:''})).status,401);
    assert.equal((await get(view('foreign-conversation'))).status,404);
    const initialRes=await get(view(current));
    assert.equal(initialRes.headers.get('cache-control'),'private, no-store');
    const initial=await ok(initialRes);
    assert.equal(initial.enabled,false);
    assert.equal(initial.text,null);
    assert.deepEqual(initial.automaticMemory,expected);
    const enabled=await ok(await post(path,{sessionId:current,revision:initial.revision,action:'set-enabled',enabled:true}));
    const saved=await ok(await post(path,{sessionId:current,revision:enabled.revision,action:'replace',text:'Synthetic existing note'}));
    assert.deepEqual(saved.automaticMemory,expected);
    for(const action of ['set-automatic-memory','observe','reflect','recall','revoke-automatic-memory']){
      const rejected=await post(path,{sessionId:current,revision:saved.revision,action,role:'observer',connectionId:'untrusted',sourceId:'untrusted'});
      assert.equal(rejected.status,400);
      const error=await rejected.json();
      assert.deepEqual(error,{code:'invalid'});
    }
    assert.equal((await post(path,{sessionId:current,revision:saved.revision,action:'set-enabled',enabled:false},{origin:'http://foreign.invalid'})).status,403);
    assert.deepEqual(await ok(await get(view(current))),saved);
    await host.close();host=undefined;
    const file=new DatabaseSync(join(workspaceDirectory,'settings.sqlite'),{readOnly:true});
    try{
      assert.equal(file.prepare("SELECT 1 FROM sqlite_schema WHERE name IN ('tori_local_memory_generation','tori_local_memory_operations')").get(),undefined,
        'status and denied mutations do not create automatic authority storage');
    }finally{file.close();}
    await qualifiedOpen();
    await ok(await post('/api/workspace',{action:'select-session',id:current}));
    const reopened=await ok(await get(view(current)));
    assert.equal(reopened.text,saved.text);
    assert.deepEqual(reopened.automaticMemory,expected);
  }finally{await host?.close();await rm(d,{recursive:true,force:true});}
});
