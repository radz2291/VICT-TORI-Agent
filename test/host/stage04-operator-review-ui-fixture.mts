// Browser proof fixture: actual Settings bundle, authenticated local Tori HTTP, native Operator.
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {ControlPlaneService,createControlPlaneSandboxSimulator} from '@victframework/control';
import {createSqliteAgentControlStores} from '@victframework/store-sqlite';
import {authenticatedActorContext,createInMemoryStores,type ActorScope} from '@victframework/runtime';
import {openStage02Coordinator} from '../../src/host/stage02-preview.ts';
import {startLocalWorkspaceServer} from '../../src/host/local-http.ts';
import {createStage04MutationFence,openStage04Operator,type Candidate,type Reference} from '../../src/stage04/operator/index.ts';
import {bindStage04OwnerReview,type Stage04OwnerReviewView} from '../../src/stage04/operator/owner-port.ts';

const root=mkdtempSync(join(tmpdir(),'tori-stage04-review-ui-'));
const appId='tori.stage04.operator-ui-proof';
const actor=(id:string,scopes:ActorScope[])=>authenticatedActorContext({actorId:id,roles:[],status:'active',createdAt:0,scopes},id);
const builder=actor('fixture-builder',['changeset.propose','changeset.read']);
const owner=actor('fixture-owner',['changeset.approve']);
const installer=actor('fixture-installer',['release.publish','release.select','changeset.commit']);
const {catalog}=createInMemoryStores();
// Freeze only this fixture clock: 007 owns real-clock immutable release reuse.
const fixtureClock=Date.now;
const publishedAt=fixtureClock();
const stores=createSqliteAgentControlStores({path:join(root,'owner-proof.sqlite')});
const native=new ControlPlaneService({catalog,stores,clock:()=>publishedAt,ids:{auditId:randomUUID,changesetId:randomUUID,changesetApprovalId:randomUUID,controlRunId:randomUUID},simulator:createControlPlaneSandboxSimulator({catalog,stores})});
const release=(label:string)=>({applicationId:appId,applicationVersion:'app-'+label,releaseVersion:'release-'+label,
  activationBinding:'composed-'+label,rendererIdentity:'renderer@1',componentRegistryIdentity:'registry@1',dataAdapterIdentity:'sqlite@1'});
const a=release('a'),b=release('b');
const reference:Reference={candidateId:'fictional-film-log',revision:'1',kind:'install'};
let candidate:Candidate={release:b,snapshot:{...reference,base:{release:a.releaseVersion,occurrence:1},
  treeDigest:'sha256:'+'b'.repeat(64),dataTransition:{kind:'additive',recordType:'fictional'}}};
let authority={grants:1}, failMount=false, mounted=0;
const fence=createStage04MutationFence();
const operator=openStage04Operator({appId,native,store:stores.control,builder,installer,fence,now:Date.now,
  approvalValidityMs:600_000,isOwner:a=>a.actorId===owner.actorId,readCandidate:async()=>candidate,
  readEvidence:async()=>'sha256:'+'a'.repeat(64),readAuthority:async()=>authority,
  async mount(){if(failMount)throw Error('fixture mount failed');mounted++;}});
await native.publishRelease(installer,a);
await native.selectRelease(installer,{applicationId:appId,releaseVersion:a.releaseVersion});

async function prepare() {
  const {review}=await operator.prepare(reference);
  const view:Stage04OwnerReviewView={id:review.id,hash:review.hash,candidateId:reference.candidateId,revision:reference.revision,
    kind:reference.kind,candidateDigest:review.digest,release:candidate.snapshot.base.release,occurrence:candidate.snapshot.base.occurrence,targetRelease:b.releaseVersion,
    expiresAt:review.expiresAt,grantedCapabilities:['fixture.practice.save'],configDiff:{newSurface:'Practice'},
    dataTransition:{kind:'additive',recordType:'fictional'}};
  return {review,view};
}
let pending:Awaited<ReturnType<typeof prepare>>|undefined=await prepare();
const stage04OwnerReview=bindStage04OwnerReview({operator,owner:async()=>owner,
  reviewed:async id=>pending&&(!id||id===pending.review.id)?pending:undefined});
const core=await openStage02Coordinator({directory:root,vaultKey:randomBytes(32)});
const host=await startLocalWorkspaceServer({
  assetsDir:resolve('var/browser-build'),stage02:core.stage02,stage04OwnerReview,
  get instructions(){return core.workspace?.instructions;},
  get agentManagement(){return core.workspace?.agentManagement;},
  get agentInstructions(){return core.workspace?.agentInstructions;},
  get providerConnections(){return core.workspace?.providerConnections;},
  createWorkspacePort:core.createWorkspacePort,
});
process.stdout.write(JSON.stringify({bootstrap:host.bootstrapUrl})+'\n');
try {
  for await (const line of process.stdin.setEncoding('utf8')) {
    for(const command of line.trim().split('\n')){
      let answer:unknown='ok';
      if(command==='change')await fence.run(()=>{authority={grants:2};});
      else if(command==='prepare')pending=await prepare();
      else if(command==='advance'){
        await native.selectRelease(installer,{applicationId:appId,releaseVersion:a.releaseVersion});
        candidate={...candidate,snapshot:{...candidate.snapshot,base:{release:a.releaseVersion,occurrence:3}}};
      }
      else if(command==='failMount')failMount=true;
      else if(command==='history')answer={mounted,selections:(await stores.control.listReleaseSelections(appId)).map(s=>s.selectionRevision).sort((a,b)=>a-b)};
      else if(command==='close')break;
      else throw Error('unknown fixture command');
      process.stdout.write(JSON.stringify(answer)+'\n');
    }
    if(line.trim()==='close')break;
  }
} finally {try{await host.close();await core.close();}finally{stores.close();rmSync(root,{recursive:true,force:true});}}
