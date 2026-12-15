import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdtemp,mkdir,writeFile,rm,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {startStandardLocalHost} from '../../src/host/standard-local-host.ts';

test('recovered ordinary authenticated text files, search and native local notes remain scoped through restart',async(t)=>{
  const root=await mkdtemp(join(await realpath(tmpdir()),'tori-fictional-recovery-'));
  const workspaceDirectory=join(root,'workspace'),assetsDirectory=join(root,'assets'),vaultKeyFile=join(root,'fixture.key');
  await mkdir(workspaceDirectory,{mode:0o700});await mkdir(assetsDirectory);
  await writeFile(vaultKeyFile,randomBytes(32),{mode:0o600});
  await writeFile(join(assetsDirectory,'index.html'),'<html>Fictional Tori qualification</html>');
  const originalFetch=globalThis.fetch;
  t.mock.method(globalThis,'fetch',(value,init)=>{
    const url=new URL(value instanceof Request?value.url:String(value));
    assert.equal(url.hostname,'127.0.0.1','only fictional loopback');
    return originalFetch(value,init);
  });
  const files='/api/environment/files',memory='/api/environment/working-memory',work='/api/workspace';
  let host, origin, cookie;
  async function open(){
    host=await startStandardLocalHost({settings:{workspaceDirectory,assetsDirectory,vaultKeyFile}});
    origin=host.server.origin;
    const boot=await fetch(host.server.bootstrapUrl,{redirect:'manual'});
    assert.equal(boot.status,303);cookie=boot.headers.getSetCookie()[0].split(';')[0];
  }
  const raw=(path,body?,overrides={})=>fetch(origin+path,{headers:{origin,cookie,'content-type':'application/json',...overrides},
    ...(body?{method:'POST',body:JSON.stringify(body)}:{})});
  const get=async(path,body?)=>{const res=await raw(path,body);assert(res.ok,JSON.stringify({path,status:res.status}));return res.json();};
  const fileList=id=>files+'?'+new URLSearchParams({sessionId:id});
  const note=id=>memory+'?'+new URLSearchParams({sessionId:id});
  const download=(id,file)=>files+'/download?'+new URLSearchParams({sessionId:id,fileId:file.fileId,revision:file.revision});
  try{
    await open();
    const first=(await get(work)).sessionId;
    assert(first);
    assert.equal((await raw(fileList(first),undefined,{cookie:''})).status,401);
    assert.equal((await raw(note(first),undefined,{origin:'http://foreign.invalid'})).status,403);
    assert.deepEqual((await get(fileList(first))).files,[]);
    const initial=await get(note(first));
    assert.equal(initial.agentId,'tori');
    assert.equal(initial.enabled,false);
    assert.equal(initial.text,null);
    const automaticMemory={schema:'tori.automatic-memory-status@1',observer:'unavailable',reflector:'unavailable',
      semanticRecall:'unavailable',reason:'local-memory-authority-not-qualified'};
    assert.deepEqual(initial.automaticMemory,automaticMemory);
    assert.equal((await raw(note(first),undefined,{cookie:''})).status,401);
    assert.equal((await raw(memory,{sessionId:first,action:'set-automatic-memory',revision:initial.revision,enabled:true})).status,400);
    assert.equal((await get(note(first))).revision,initial.revision);
    const skills='/api/environment/skills';
    const beforeSkills=await get(skills);
    assert.equal(beforeSkills.modelDispatch,'governed');
    const bundle={skillMd:'---\nname: scene-notes\ndescription: Fictional continuity.\n---\nMark the eyeline.',
      references:[{path:'camera/eyelines.md',text:'Fictional note A.'},{path:'lighting/levels.txt',text:'Fictional note B.'}]};
    const {preview}=await get(skills,{operation:'preview',source:'imported-text',bundle});
    const stored=await get(skills,{operation:'save',source:'imported-text',bundle,
      reviewedDigest:preview.digest,expectedRevision:beforeSkills.revision});
    assert.equal(stored.skills[0].enabled,false);
    const skillOn=await get(skills,{operation:'set-enabled',name:preview.name,digest:preview.digest,
      enabled:true,expectedRevision:stored.revision});
    assert.equal(skillOn.modelDispatch,'governed');
    assert.equal(skillOn.skills[0].enabled,true);
    assert.equal((await raw(skills,{operation:'set-assignment',name:preview.name,digest:preview.digest,
      profileId:'tori',enabled:true,expectedRevision:stored.revision})).status,409);
    const assigned=await get(skills,{operation:'set-assignment',name:preview.name,digest:preview.digest,
      profileId:'tori',enabled:true,expectedRevision:skillOn.revision});
    assert.deepEqual(assigned.skills[0].assignedProfiles,['tori']);
    assert.equal(assigned.modelDispatch,'governed');
    const body={sessionId:first,operation:'upload',name:'Scene.md',text:'cobalt rehearsal notes\r\n'};
    const uploaded=(await get(files,body)).file;
    assert.equal(await (await raw(download(first,uploaded))).text(),body.text);
    const search={sessionId:first,operation:'search',query:'cobalt'};
    const hit=await get(files,search);
    assert.deepEqual(hit.hits.map(({fileId,revision})=>({fileId,revision})),[{fileId:uploaded.fileId,revision:uploaded.revision}]);
    const next=(await get(files,{sessionId:first,operation:'edit',fileId:uploaded.fileId,revision:uploaded.revision,text:'amber fixture'})).file;
    assert.equal((await raw(download(first,uploaded))).status,409);
    assert.deepEqual((await get(files,search)).hits,[]);
    const enabled=await get(memory,{sessionId:first,action:'set-enabled',revision:initial.revision,enabled:true});
    assert.equal(enabled.enabled,true);
    const saved=await get(memory,{sessionId:first,action:'replace',revision:enabled.revision,text:'Fictional amber note.'});
    assert.equal(saved.text,'Fictional amber note.');
    assert.deepEqual(saved.automaticMemory,automaticMemory);
    for(const action of ['set-automatic-memory','observe','reflect','recall','revoke-automatic-memory'])
      assert.equal((await raw(memory,{sessionId:first,action,revision:saved.revision,connectionId:'fictional',sourceId:'forged'})).status,400);
    assert.deepEqual(await get(note(first)),saved);
    assert.equal((await raw(memory,{sessionId:first,action:'replace',revision:enabled.revision,text:'stale attempt'})).status,409);
    const beforeSwitch=await get(work);
    await get(work,{action:'select-agent',id:'tori.reviewer',sessionId:first,responderRevision:beforeSwitch.responderRevision});
    const reviewer=await get(note(first));
    assert.equal(reviewer.agentId,'tori.reviewer');assert.equal(reviewer.enabled,false);assert.equal(reviewer.text,null);
    const withReviewer=await get(work);
    await get(work,{action:'select-agent',id:'tori',sessionId:first,responderRevision:withReviewer.responderRevision});
    await get(work,{action:'create-conversation'});
    const second=(await get(work)).sessionId;
    assert.notEqual(first,second);
    assert.equal((await raw(note(first))).status,404);
    assert.equal((await raw(download(second,next))).status,404);
    const secondSearch=await get(files,{...search,sessionId:second,query:'amber'});
    assert.deepEqual(secondSearch.hits,[]);
    await host.close();host=undefined;await open();
    await get(work,{action:'select-session',id:first});
    assert.equal(await (await raw(download(first,next))).text(),'amber fixture');
    const afterRestart=await get(note(first));
    assert.equal(afterRestart.text,saved.text);
    assert.deepEqual(afterRestart.automaticMemory,automaticMemory);
    const inspected=await get(skills,{operation:'inspect',name:preview.name,digest:preview.digest});
    assert.deepEqual(inspected.detail.references,bundle.references);
    assert.equal(inspected.modelDispatch,'governed');
    const reopened=await get(skills);
    assert.equal(reopened.skills[0].enabled,true);
    assert.deepEqual(reopened.skills[0].assignedProfiles,['tori']);
    const revoked=await get(skills,{operation:'set-assignment',name:preview.name,digest:preview.digest,
      profileId:'tori',enabled:false,expectedRevision:reopened.revision});
    assert.deepEqual(revoked.skills[0].assignedProfiles,[]);
    const off=await get(memory,{sessionId:first,action:'set-enabled',revision:saved.revision,enabled:false});
    assert.equal(off.text,null);assert.equal(off.hasStoredText,true);
    const cleared=await get(memory,{sessionId:first,action:'delete',revision:off.revision});
    assert.equal(cleared.enabled,false);assert.equal(cleared.hasStoredText,false);
  }finally{await host?.close();await rm(root,{recursive:true,force:true});}
});
