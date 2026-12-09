import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync,mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { authenticatedActorContext,ConversationDeletionCoordinator } from '@victframework/runtime';
import { OwnerConversationDeleteCommand } from '@victframework/control';
import { createSqliteAgentGovernanceStore } from '@victframework/store-sqlite';
import { openWorkspaceStore } from '../../src/workspace/store.ts';
import { branchTreeScopeStamp,openDedicatedBranchTreeColdReview,type DedicatedBranchTreeColdAuthority } from '../../src/host/dedicated-branch-tree-cold-review.ts';
import {
  assertDedicatedDeletionStartup,createDedicatedDeletionWorkspace,openDedicatedDeletionHost,
  verifyDedicatedBranchTreeReview,type DedicatedDeletionStartupPermit,
} from '../../src/host/dedicated-deletion-startup.ts';

const actorId='tori.native.owner';
const actor=authenticatedActorContext({actorId,roles:[],scopes:['conversation.delete'],status:'active',createdAt:1},actorId);
const selectedReleaseVersion='v1_'+'a'.repeat(64);
const declaredResourceId='qualification-only-archived-chat';
const rejected=/TORI_(DEDICATED_DELETE|BRANCH_TREE_COLD_AUTHORITY)_UNAVAILABLE/;
const fresh=()=>createDedicatedDeletionWorkspace(join(mkdtempSync(join(tmpdir(),'tori-cold-tree-proof-')),'review'),'branch-tree-review');

test('separate mode holds existing lease and denies ordinary open, absent package, and missing declaration',async()=>{
  const directory=fresh();
  let routes=0, authorityReads=0;
  const openVerifiedReviewRoutes=async()=>{routes++;return {close(){}};};
  await assert.rejects(openDedicatedDeletionHost({directory,recover:async()=>({pending:0}),openRoutes:openVerifiedReviewRoutes}),rejected);
  assert.throws(()=>assertDedicatedDeletionStartup(directory,undefined,true),rejected);
  let savedPermit:DedicatedDeletionStartupPermit|undefined;
  await assert.rejects(openDedicatedBranchTreeColdReview({directory,selectedReleaseVersion,declaredResourceId,openVerifiedReviewRoutes,
    async loadInstalledAuthority(permit){
      savedPermit=permit;
      assert.equal(verifyDedicatedBranchTreeReview(directory,permit),true);
      assert.throws(()=>assertDedicatedDeletionStartup(directory,permit,true),rejected);
      await assert.rejects(openDedicatedDeletionHost({directory,mode:'branch-tree-review',recover:async()=>({pending:0}),openRoutes:openVerifiedReviewRoutes}),rejected);
      return null;
    },
  }),rejected);
  assert.ok(savedPermit);
  assert.equal(verifyDedicatedBranchTreeReview(directory,savedPermit),false);
  const missingDeclaration:DedicatedBranchTreeColdAuthority={
    async inspectSelectedOwnerAction(){authorityReads++;return null;},
    async loadDurablePlan(){throw Error('must not attempt cold authority');},
    async resumeCold(){throw Error('must not dispatch');},
    async readDurableSettlement(){throw Error('must not claim settlement');},
  };
  await assert.rejects(openDedicatedBranchTreeColdReview({directory,selectedReleaseVersion,declaredResourceId,openVerifiedReviewRoutes,
    async loadInstalledAuthority(){return missingDeclaration;},
  }),rejected);
  assert.equal(authorityReads,1);
  assert.equal(routes,0);
  assert.equal(existsSync(join(directory,'workspaces.sqlite')),false);
});

test('genuine VICT leaf-only confirmation remains pending and cannot dispatch this branch review',async()=>{
  const directory=fresh();
  const state=openWorkspaceStore(join(directory,'workspaces.sqlite'),{ownerActorId:actorId,sharedConversation:true,
    // This fixture uses the existing leaf-only authority solely to create a genuine old-form receipt.
    deletionQualification:{
      capture:()=>({releaseVersion:selectedReleaseVersion,lineageRevision:'leaf-only-qualification',status:'leaf',busy:false}),
      hasExclusiveLeaf:()=>true,canErase:()=>true,
    }});
  const journal=createSqliteAgentGovernanceStore({path:join(directory,'deletion-journal.sqlite')});
  const workspace=state.ensureDefaultWorkspace(actor);
  const chat=state.createOwnerChat(actor,{workspaceId:workspace.id,profileId:'fixture',title:'Generated leaf-only chat'});
  const sibling=state.createOwnerChat(actor,{workspaceId:workspace.id,profileId:'fixture',title:'Sibling '+randomUUID()});
  const archive=state.mutateChatMetadata(actor,{workspaceId:workspace.id,sessionId:chat.id,operation:'archive',expectedRevision:0})!;
  const authority=state.deletionAuthority!;
  const command=new OwnerConversationDeleteCommand({authority,coordinator:new ConversationDeletionCoordinator({governance:journal,
    domain:{async deleteConversation(){throw Error('qualification: no mutating erasure adapter installed');}},
    memory:{async deleteConversationThread(){throw Error('qualification: no mutating erasure adapter installed');}},
  })});
  const target={workspaceId:workspace.id,chatId:chat.id,archiveRevision:archive.revision};
  const prepared=command.prepare(actor,target);
  assert.equal(prepared.status,'confirmation-required');
  if(prepared.status!=='confirmation-required')throw Error('old proof did not produce real confirmation');
  assert.deepEqual(await command.confirm(actor,{...target,confirmation:{receiptId:prepared.receiptId}}),{status:'deleting'});
  const previous=await journal.listDeletionIntents();
  assert.equal(authority.listDeleting().length,1);
  assert.equal(previous.length,1);
  journal.close();state.close();
  let loads=0,routes=0;
  await assert.rejects(openDedicatedBranchTreeColdReview({directory,selectedReleaseVersion,declaredResourceId,
    async loadInstalledAuthority(){loads++;return null;},
    async openVerifiedReviewRoutes(){routes++;return {close(){}};},
  }),rejected);
  assert.equal(loads,0);
  assert.equal(routes,0);
  const db=new DatabaseSync(join(directory,'workspaces.sqlite'),{readOnly:true});
  try{
    const fence=db.prepare('SELECT state,receipt FROM tori_conversation_deletion_fence WHERE chat_id=?').get(chat.id);
    assert.equal(fence?.state,'deleting');
    assert.equal(fence?.receipt,prepared.receiptId);
    assert.ok(db.prepare('SELECT 1 FROM tori_work_session WHERE id=?').get(chat.id));
    assert.ok(db.prepare('SELECT 1 FROM tori_work_session WHERE id=?').get(sibling.id));
  }finally{db.close();}
});

test('confirmation-time stamp binds owner, release, topology revision and exact native and Control sets',()=>{
  const fence={actorId,workspaceId:'workspace',chatId:'chat',conversationId:'conversation',archiveRevision:8,releaseVersion:selectedReleaseVersion};
  const topology={rootId:'native-root',resourceId:'native-owner',authorizedThreadIds:['native-root','native-child'],expectedRevision:12n};
  const control=['vict-conv-conversation','control-branch'];
  const digest=branchTreeScopeStamp(fence,topology,control);
  assert.equal(branchTreeScopeStamp(fence,{...topology,authorizedThreadIds:[...topology.authorizedThreadIds].reverse()},[...control].reverse()),digest);
  assert.notEqual(branchTreeScopeStamp({...fence,archiveRevision:9},topology,control),digest);
  assert.notEqual(branchTreeScopeStamp({...fence,actorId:'other-owner'},topology,control),digest);
  assert.notEqual(branchTreeScopeStamp(fence,{...topology,expectedRevision:13n},control),digest);
  assert.notEqual(branchTreeScopeStamp(fence,{...topology,authorizedThreadIds:[...topology.authorizedThreadIds,'sibling']},control),digest);
  assert.notEqual(branchTreeScopeStamp(fence,topology,control.slice(0,1)),digest);
});
