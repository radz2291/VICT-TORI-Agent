import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {tmpdir} from 'node:os';
const overlay=resolve(process.env.VICT_REVIEWED_OVERLAY);
const mod=(p)=>import(pathToFileURL(join(overlay,p)).href);
const {ControlPlaneService,resolveActorContext}=await mod('control-plane.js');
const {createSqliteAgentControlStores}=await mod('agent-control-adapter.js');
const time=1730000000000;
const otherHash='v1_'+'b'.repeat(64);

test('real native ControlPlaneService resolves ordinary scopes, commits only the reviewed vote and not selection',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'vict-native-reviewed-'));
  const db=new DatabaseSync(join(dir,'synthetic.sqlite'));
  db.exec('PRAGMA foreign_keys=ON;');
  const stores=createSqliteAgentControlStores({database:db});
  const engine=new ControlPlaneService({stores,catalog:{},clock:()=>time,ids:{
    changesetId:randomUUID,changesetApprovalId:randomUUID,auditId:randomUUID,controlRunId:randomUUID,
  }});
  try {
    for (const [actorId,roles,status] of [['fixture-owner',['approver'],'active'],
      ['fixture-reader',['viewer'],'active'],['fixture-disabled',['approver'],'disabled'],
      ['fixture-installer',['administrator'],'active']])
      await stores.actors.upsert({actorId,roles,status,createdAt:0});
    const owner=await resolveActorContext(stores.actors,'fixture-owner');
    const reader=await resolveActorContext(stores.actors,'fixture-reader');
    await assert.rejects(resolveActorContext(stores.actors,'fixture-disabled'),/AUTHENTICAT/);
    const installer=await resolveActorContext(stores.actors,'fixture-installer');
    const app='tori.fixture';
    for(const v of ['old','target']) await engine.publishRelease(installer,{
      releaseVersion:'rel-'+v,applicationId:app,applicationVersion:'app-'+v,rendererIdentity:'renderer@1',
      componentRegistryIdentity:'registry@1',dataAdapterIdentity:'adapter@1',activationBinding:'activated',
    });
    await engine.selectRelease(installer,{applicationId:app,releaseVersion:'rel-old'});
    const prior=await stores.control.listReleaseSelections(app);
    assert.equal(prior.length,1);
    assert.equal(prior[0].releaseVersion,'rel-old');
    const save=async changesetId=>{
      const proposal=await engine.propose(installer,{
        changesetId,base:{kind:'release',subjectId:app,expectedVersion:'rel-old',expectedSelectionRevision:1},
        operations:[{kind:'select-release',applicationId:app,releaseVersion:'rel-target'}],
        rationale:'Exact fictional reviewed release',riskClass:'low',requiredApproverCount:1,expiresAt:time+5000,
      });
      const run=await engine.executeChangeSetCheck(installer,{changesetId,kind:'validation'});
      assert.equal(run.outcome,'passed');
      await engine.attachValidationEvidence(installer,{changesetId,runId:run.runId});
      return proposal.contentHash;
    };
    const hash=await save('fictional-review');
    const input={changesetId:'fictional-review',expectedContentHash:hash,decision:'approved'};
    let getterInvoked=false;
    const hostile={...input,get expectedContentHash(){getterInvoked=true;return hash;}};
    await assert.rejects(engine.decideReviewed(owner,hostile));
    assert.equal(getterInvoked,false);
    await assert.rejects(engine.decideReviewed(reader,input),/VICT_ACTOR_SCOPE_DENIED/);
    await assert.rejects(engine.decideReviewed(owner,{...input,expectedContentHash:otherHash}),/reviewed content is no longer current/);
    assert.deepEqual(await stores.control.listChangeSetApprovals(input.changesetId),[]);
    assert.equal((await stores.control.getChangeSet(input.changesetId)).status,'draft');
    const result=await engine.decideReviewed(owner,input);
    assert.equal(result.record.status,'approved');
    assert.equal(result.decision.contentHash,hash); assert.equal(result.decision.approverActorId,owner.actorId);
    assert.equal((await stores.control.listChangeSetApprovals(input.changesetId)).length,1);
    assert.deepEqual(await stores.control.listReleaseSelections(app),prior);
    await assert.rejects(engine.decideReviewed(owner,input),/no longer open/);
    const noCapability=new ControlPlaneService({stores:{...stores,
      control:{...stores.control,recordReviewedChangeSetDecision:undefined}},catalog:{},clock:()=>time});
    await assert.rejects(noCapability.decideReviewed(owner,input),/no native reviewed-decision transaction/);
    await save('fictional-stock');
    assert.equal((await engine.decide(owner,{changesetId:'fictional-stock',decision:'approved'})).record.status,'approved');
    assert.deepEqual(await stores.control.listReleaseSelections(app),prior);
  } finally {db.close();rmSync(dir,{recursive:true,force:true});}
});
