import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {authenticatedActorContext,createInMemoryStores,type ActorScope} from '@victframework/runtime';
import {ControlPlaneService,createControlPlaneSandboxSimulator} from '@victframework/control';
import {createSqliteAgentControlStores} from '@victframework/store-sqlite';
import {proposeExtensionRelease} from '../../src/host/extension-release-proposal.ts';

const actor=(id:string,scopes:ActorScope[])=>authenticatedActorContext({actorId:id,roles:[],status:'active',createdAt:0,scopes},id);
const release=(label:string)=>({
  applicationId:'tori.extension-approval-fixture',applicationVersion:'app-'+label,releaseVersion:'release-'+label,
  activationBinding:'composed-'+label,rendererIdentity:'renderer@1',componentRegistryIdentity:'registry@1',dataAdapterIdentity:'sqlite@1',
});
test('real VICT ChangeSet and native store fence extension selection to the fresh owner-approved occurrence',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'tori-extension-proposal-'));
  const stores=createSqliteAgentControlStores({path:join(dir,'control.sqlite')});
  t.after(()=>{stores.close();rmSync(dir,{recursive:true,force:true});});
  const native=createInMemoryStores(),catalog=native.catalog,clock=()=>1_000;
  let sequence=0;
  const id=(kind:string)=>'fixture-'+kind+'-'+ ++sequence;
  const operator=new ControlPlaneService({catalog,stores,clock,simulator:createControlPlaneSandboxSimulator({catalog,stores}),
    ids:{changesetId:()=>id('change'),changesetApprovalId:()=>id('approval'),auditId:()=>id('audit'),controlRunId:()=>id('run')}});
  const builder=actor('fixture-builder',['changeset.propose']);
  const owner=actor('fixture-owner',['changeset.approve']);
  const installer=actor('fixture-installer',['release.publish','release.select','changeset.commit']);
  const a=release('a'),b=release('b'),c=release('c');
  await operator.publishRelease(installer,a);
  await operator.selectRelease(installer,{applicationId:a.applicationId,releaseVersion:a.releaseVersion});
  const propose=(next:ReturnType<typeof release>,id:string,occurrence=1)=>proposeExtensionRelease({operator,durable:stores.control,builder,
    candidate:{release:next,expected:{release:a.releaseVersion,occurrence}},changesetId:id,expiresAt:20_000});
  const prepare=async(changesetId:string)=>{
    const validation=await operator.executeChangeSetCheck(builder,{changesetId,kind:'validation'});
    const simulation=await operator.executeChangeSetCheck(builder,{changesetId,kind:'simulation'});
    assert.equal(validation.outcome,'passed');
    assert.equal(simulation.outcome,'passed');
    await operator.attachValidationEvidence(builder,{changesetId,runId:validation.runId});
    await operator.attachSimulationEvidence(builder,{changesetId,runId:simulation.runId});
  };
  await assert.rejects(propose(b,'fixture-unstaged'),/TORI_RELEASE_CANDIDATE_UNSTAGED/);
  await operator.publishRelease(installer,b);
  await assert.rejects(propose({...b,activationBinding:'wrong'},'fixture-wrong'),/TORI_RELEASE_CANDIDATE_UNSTAGED/);
  await operator.publishRelease(installer,c);
  const candidate=await propose(b,'fixture-change-b');
  assert.equal(candidate.base.expectedSelectionRevision,1);
  assert.equal((await stores.control.getSelectedRelease(a.applicationId))?.releaseVersion,a.releaseVersion);
  await assert.rejects(operator.decide(builder,{changesetId:candidate.changesetId,decision:'approved'}));
  await assert.rejects(operator.commit(installer,{changesetId:candidate.changesetId}));
  await prepare(candidate.changesetId);
  const second=await propose(c,'fixture-change-c');
  await prepare(second.changesetId);
  await operator.decide(owner,{changesetId:second.changesetId,decision:'approved'});
  await operator.decide(owner,{changesetId:candidate.changesetId,decision:'approved'});
  assert.equal((await stores.control.getSelectedRelease(a.applicationId))?.releaseVersion,a.releaseVersion);
  const applied=await operator.commit(installer,{changesetId:candidate.changesetId});
  assert.equal(applied.record.status,'committed');
  assert.equal((await stores.control.getSelectedRelease(a.applicationId))?.activationBinding,b.activationBinding);
  assert.equal((await stores.control.listReleaseSelections(a.applicationId)).length,2);
  assert.equal((await operator.commit(installer,{changesetId:candidate.changesetId})).record.status,'committed');
  assert.equal((await stores.control.listReleaseSelections(a.applicationId)).length,2);
  await operator.rollbackRelease(installer,{applicationId:a.applicationId,targetReleaseVersion:a.releaseVersion});
  await assert.rejects(operator.commit(installer,{changesetId:second.changesetId}),{code:'VICT_CONTROL_BASE_STALE'});
  assert.ok(!(await stores.control.listReleaseSelections(a.applicationId)).some(row=>row.releaseVersion===c.releaseVersion));
  assert.equal((await stores.control.getSelectedRelease(a.applicationId))?.releaseVersion,a.releaseVersion);
});
