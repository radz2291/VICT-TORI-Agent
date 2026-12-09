import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
const origin=new URL(process.argv[2]).origin;
const boot=await fetch(process.argv[2],{redirect:'manual'});
assert.equal(boot.status,303);
const cookie=boot.headers.getSetCookie()[0]?.split(';')[0];
assert.ok(cookie);
const headers={Cookie:cookie,Origin:origin,'Content-Type':'application/json'};
const get=async()=>{const r=await fetch(origin+'/api/workspace',{headers});assert.equal(r.status,200);return r.json();};
const post=async(body,expected=200)=>{
 const r=await fetch(origin+'/api/workspace',{method:'POST',headers,body:JSON.stringify(body)});
 const text=await r.text();
 assert.equal(r.status,expected,text);
 return JSON.parse(text);
};
async function done(after){
 for(let i=0;i<100;i++){const view=await get();if(view.run?.phase==='completed'&&view.run.id!==after)return view;await new Promise(resolve=>setTimeout(resolve,40));}
 throw new Error('timed out waiting for actual turn completion');
}
const command=(view,operation,messageId,fields={})=>({action:'inline-version',sessionId:view.sessionId,projectionRevision:view.revision,release:view.nativeConversation.projection.release,operation,messageId,...fields});
async function send(text,requestId){
 const view=await get(),projection=view.nativeConversation.projection,old=view.run?.id;
 await post({action:'native-conversation',actionId:'tori.conversation.send',sessionId:projection.sessionId,projectionRevision:projection.revision,release:projection.release,text,requestId:randomUUID()});
 return done(old);
}
const root=await send('ROOT_FIRST','root-first');
const original=await send('ROOT_LATER','root-later');
const logical=original.sessionId, firstId=original.messages[0].id, laterId=original.messages[2].id;
const patch={text:'BRANCH_LATER',requestId:randomUUID()};
await post(command(original,'save',laterId,patch),409);
const blocked=await get();
assert.deepEqual(blocked.messages,original.messages);
await post(command(blocked,'save',laterId,patch));
const branch=await done(original.run.id);
assert.equal(branch.messages[0].id,firstId);
const beforeNested=await send('INNER_ORIGINAL','nested-original');
await post(command(beforeNested,'save',beforeNested.messages[4].id,{text:'INNER_REVISED',requestId:randomUUID()}));
const nested=await done(beforeNested.run.id);
const expectedPrevious=nested.messages;
assert.equal(nested.messages[0].id,firstId);
assert.match(nested.messages.map(m=>m.text).join(' '),/ROOT_FIRST.*BRANCH_LATER.*INNER_REVISED/);
const nestedRequest={text:'INHERITED_FIRST_REVISED',requestId:randomUUID()};
await post(command(nested,'save',firstId,nestedRequest));
const revised=await done(nested.run.id);
assert.equal(revised.sessions.length,1);
assert.equal(revised.sessionId,logical);
assert.deepEqual(revised.messages.map(x=>x.text),['INHERITED_FIRST_REVISED','Synthetic response to INHERITED_FIRST_REVISED']);
const editedId=revised.messages[0].id;
assert.deepEqual(revised.nativeConversation.projection.inlineVersions.items[0],{messageId:editedId,number:2,total:2});
const prev=await post(command(revised,'previous',editedId));
assert.deepEqual(prev.messages,expectedPrevious);
assert.equal(prev.run,null);
assert.deepEqual(prev.nativeConversation.projection.inlineVersions.items[0],{messageId:firstId,number:1,total:2});
const reloaded=await get();
assert.deepEqual(reloaded.messages,expectedPrevious);
const next=await post(command(reloaded,'next',firstId));
assert.equal(next.run,null);
assert.deepEqual(next.messages,revised.messages);
const nextReload=await get();
assert.deepEqual(nextReload.messages,revised.messages);
assert.equal(nextReload.sessions.length,1);
console.log('PASS exact declared Tori HTTP inherited user edit from nested path; Previous restores nested continuation, Next restores revision, no new run, reload keeps same chat and selection.');
