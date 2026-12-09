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
const one=await send('Original first message','original-first');
const original=await send('Original downstream message','original-later');
const originalId=original.messages[0].id, logical=original.sessionId;
assert.equal(original.sessions.length,1);
assert.equal(original.nativeConversation.projection.inlineVersions.items.find(x=>x.messageId===originalId).total,1);
const edited={text:'Revised first message',requestId:randomUUID()};
for(const invalid of [
  {body:command(original,'save',originalId,{...edited,targetPath:'forged'}),status:400,code:'INVALID_ACTION'},
  {body:command(original,'save',originalId,{...edited,sessionId:'foreign-session'}),status:409,code:'INLINE_VERSION_REJECTED'},
  {body:command(original,'save',originalId,{...edited,release:{...original.nativeConversation.projection.release,selectionOccurrence:'forged'}}),status:409,code:'INLINE_VERSION_REJECTED'},
  {body:command(original,'save',originalId,{...edited,projectionRevision:original.revision+1}),status:409,code:'INLINE_VERSION_REJECTED'},
]){
  assert.equal((await post(invalid.body,invalid.status)).error,invalid.code);
  const unchanged=await get();
  assert.deepEqual(unchanged.messages,original.messages);
  assert.equal(unchanged.run.id,original.run.id);
}
const inspectorResponse=await fetch(origin+'/api/inspection/native',{headers});
assert.equal(inspectorResponse.status,200);
const inspection=await inspectorResponse.json();
assert.equal(inspection.selection.generation,original.nativeConversation.projection.release.selectionOccurrence);
for(const op of ['save','previous','next']){
  const trace=inspection.versionActionTraces?.[op];
  assert.equal(trace?.state,'available',op);
  assert.equal(trace.source.generation,inspection.selection.generation);
  assert.equal(trace.source.releaseVersion,inspection.selection.releaseVersion);
  const action=trace.details.find(node=>node.kind==='action'&&node.localId==='tori.conversation.version.'+op);
  const resource=trace.nodes.find(node=>node.kind==='resource'&&node.localId==='tori.conversation.versions');
  assert.equal(action?.source.state,'matched');
  assert.equal(action?.source.span.file,'declarations/inline-versions.yaml');
  assert.ok(resource);
  assert.ok(trace.edges.some(edge=>edge.kind==='writes'&&edge.from===action.key&&edge.to===resource.key&&
    edge.sources.some(source=>source.includes('native-binding'))));
}
await post(command(original,'save',originalId,edited),409);
const failed=await get();
assert.equal(failed.run.id,original.run.id);
assert.deepEqual(failed.messages,original.messages);
const sent=await post(command(failed,'save',originalId,edited));
const revision=await done(original.run.id);
assert.equal(revision.sessionId,logical);
assert.equal(revision.sessions.length,1);
assert.deepEqual(revision.messages.map(x=>x.text),['Revised first message','Synthetic response to Revised first message']);
const revisedId=revision.messages[0].id;
assert.deepEqual(revision.nativeConversation.projection.inlineVersions.items[0],{messageId:revisedId,number:2,total:2});
const back=await post(command(revision,'previous',revisedId));
assert.equal(back.run,null);
assert.deepEqual(back.messages,original.messages);
assert.deepEqual(back.nativeConversation.projection.inlineVersions.items[0],{messageId:originalId,number:1,total:2});
const next=await post(command(back,'next',originalId));
assert.equal(next.run,null);
assert.deepEqual(next.messages,revision.messages);
await post(command(next,'save',revisedId,{text:'Nested first message',requestId:randomUUID()}));
const nested=await done();
assert.equal(nested.sessionId,logical);
assert.deepEqual(nested.messages.map(x=>x.text),['Nested first message','Synthetic response to Nested first message']);
assert.deepEqual(nested.nativeConversation.projection.inlineVersions.items[0],{messageId:nested.messages[0].id,number:3,total:3});
assert.equal(nested.sessions.length,1);
console.log('PASS actual Tori HTTP transport: first and nested edits, failure preserves original and exact retry, Previous/Next inert under one chat.');
