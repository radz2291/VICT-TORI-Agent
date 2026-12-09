import assert from 'node:assert/strict';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openInlinePaths} from '../../src/host/inline-path-review.ts';

const dir=await mkdtemp(join(tmpdir(),'tori-inherited-path-membership-'));
const invoke=(db,sourceId,requestId,child,physicalParent=sourceId)=>{
  const edit={sourceId,requestId,anchorId:'earlier-user',text:'Synthetic replacement'};
  db.begin('one-chat',edit);
  db.finish('one-chat',requestId,child,physicalParent);
  return edit;
};
let db=openInlinePaths(dir);
try {
  db.root('one-chat','root');
  db.root('foreign-chat','foreign');
  invoke(db,'root','direct-request','child');
  invoke(db,'child','nested-request','nested');
  const edit=invoke(db,'nested','inherited-request','revised-inherited','root');
  const expected=[
    {id:'child',parentId:'root'},{id:'nested',parentId:'child'},
    {id:'revised-inherited',parentId:'root'},{id:'root',parentId:null},
  ];
  assert.deepEqual(db.archivedMembership('one-chat','root'),expected);
  assert.throws(()=>db.finish('one-chat',edit.requestId,'revised-inherited','foreign'),/SCOPE_DENIED/);
  assert.throws(()=>db.finish('one-chat',edit.requestId,'revised-inherited','child'),/SCOPE_DENIED/);
  assert.deepEqual(db.editOrigin('one-chat','revised-inherited'),{sourceId:'nested',anchorId:'earlier-user'});
  db.close(); db=openInlinePaths(dir);
  assert.equal(db.active('one-chat'),'revised-inherited');
  assert.deepEqual(db.archivedMembership('one-chat','root'),expected);
  assert.deepEqual(db.editOrigin('one-chat','revised-inherited'),{sourceId:'nested',anchorId:'earlier-user'});
  console.log('PASS durable physical archive membership, logical edit origin, foreign and conflicting parent refusal, and reopen');
} finally {db.close();}
