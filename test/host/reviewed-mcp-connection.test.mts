import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createToolSettingsCatalog,openToolAssignments} from '../../src/host/tool-assignments.ts';
import {openReviewedMcpConnectionSettings,toolRevision,parseReviewedMcpIntent} from '../../src/host/reviewed-mcp-connection.ts';

test('closed dormant refresh authority: exact approval, monotonic ABA, existing grants, cold/pre/post refusal',async()=>{
  const directory=await mkdtemp(join(tmpdir(),'fictional-dormant-'));
  const filename=join(directory,'fixture.sqlite'),workspace='fictional-dormant',release='reviewed-release',occurrence=5;
  const toolId='tori.mcp-fictional-pilot.read-checklist',profileId='tori',sameScope={workspace,release,occurrence,epoch:3};
  let scope:typeof sameScope|undefined=sameScope,db;
  const issued=new WeakMap<object,string>();
  let driftAtApproval=false,expireAtApproval=false,now=1000;
  const authority={current:()=>scope,verifyFreshApproval(value,pending){
    if(!value||typeof value!=='object'||issued.get(value)!==JSON.stringify(pending))return false;
    issued.delete(value);
    if(driftAtApproval)scope={...sameScope,occurrence:occurrence+1};
    if(expireAtApproval)now=pending.expiresAt;
    return true;
  }};
  function receipt(pending){
    const proof=Object.freeze({});
    issued.set(proof,JSON.stringify(pending));
    return proof;
  }
  function open(){
    db=new DatabaseSync(filename);
    const connections=openReviewedMcpConnectionSettings(db,workspace,authority,()=>now);
    const grants=openToolAssignments(db,workspace),selection={releaseVersion:release,occurrence};
    const still=()=>scope?.workspace===workspace&&scope?.release===release&&scope?.occurrence===occurrence;
    if(still())grants.observeSelection(selection,still);
    const catalog=createToolSettingsCatalog(grants,{selection,stillCurrent:still,profiles:()=>[
      {id:'tori',title:'Tori',available:true},{id:'tori.reviewer',title:'Reviewer',available:true}],
      tools:()=>{
        const current=connections.snapshot();
        return current?[{id:toolId,revision:toolRevision(current),title:'Same displayed name',
          description:'Dormant fixture',source:'Fixed approved adapter',effect:'read',available:true,inputSchema:{}}]:[];
      }});
    const command=(toolRevision:string,enabled:boolean)=>catalog.command({action:'set-agent-grant',revision:catalog.view().revision,
      toolId,toolRevision,profileId,enabled});
    const allows=(toolRevision:string)=>catalog.allows({toolId,toolRevision,profileId});
    const grantRev=(revision:string)=>allows(revision)?catalog.view().revision:undefined;
    return {connections,catalog,command,allows,grantRev};
  }
  try{
    let {connections,catalog,command,allows,grantRev}=open();
    assert.equal(connections.snapshot(),undefined);assert.deepEqual(catalog.view().tools,[]);
    assert.equal(parseReviewedMcpIntent({kind:'prepare-reviewed-mcp',expectedRevision:0,target:'b',endpoint:'x'}),undefined);
    assert.deepEqual(parseReviewedMcpIntent({kind:'prepare-reviewed-mcp',expectedRevision:0,target:'b'}),
      {kind:'prepare-reviewed-mcp',expectedRevision:0,target:'b'});
    assert.throws(()=>connections.prepare({expectedRevision:0,target:'a',url:'https://not-a-fixture.invalid'}),/INVALID/);
    const oldProposal=connections.prepare({expectedRevision:0,target:'b'}),oldProof=receipt(oldProposal);
    const expiring=connections.prepare({expectedRevision:0,target:'a'});
    expireAtApproval=true;
    assert.throws(()=>connections.approve(expiring.nonce,receipt(expiring)),/STALE/);
    assert.equal(connections.snapshot(),undefined);
    assert.equal(connections.pending(),undefined);
    expireAtApproval=false;
    const proposedA=connections.prepare({expectedRevision:0,target:'a'});
    assert.throws(()=>connections.approve(oldProposal.nonce,oldProof),/STALE/);
    assert.throws(()=>connections.approve(proposedA.nonce,oldProof),/APPROVAL_REQUIRED/);
    assert.throws(()=>connections.approve(proposedA.nonce,{owner:true}),/APPROVAL_REQUIRED/);
    const authA=receipt(proposedA),a=connections.approve(proposedA.nonce,authA);
    assert.throws(()=>connections.approve(proposedA.nonce,authA),/STALE/);
    assert.equal(connections.capture(grantRev),undefined);
    const aKey=toolRevision(a);
    command(aKey,true);
    assert.equal(catalog.allows({toolId,toolRevision:aKey,profileId:'tori.reviewer'}),false);
    const inFlight=connections.capture(grantRev);assert(inFlight);
    assert.equal(connections.stillCurrent(inFlight,grantRev),true);
    const pendingB=connections.prepare({expectedRevision:1,target:'b'});
    assert.equal(connections.stillCurrent(inFlight,grantRev),true);
    driftAtApproval=true;
    assert.throws(()=>connections.approve(pendingB.nonce,receipt(pendingB)),/STALE/);
    assert.equal(connections.snapshot(),undefined);
    scope=sameScope;driftAtApproval=false;
    assert.equal(connections.snapshot()?.revision,1,'scope changed at approval so CAS did not commit');
    const b=connections.approve(pendingB.nonce,receipt(pendingB)),bKey=toolRevision(b);
    assert.equal(b.revision,2);assert.notEqual(b.fingerprint,a.fingerprint);
    assert.equal(catalog.view().tools[0].id,toolId);
    assert.equal(catalog.view().tools[0].title,'Same displayed name');
    assert.deepEqual(catalog.view().tools[0].grantedProfileIds,[]);
    assert.equal(allows(aKey),false);assert.equal(connections.stillCurrent(inFlight,grantRev),false);
    assert.equal(connections.capture(grantRev),undefined);assert.throws(()=>command(aKey,true),/TORI_TOOL_UNAVAILABLE/);
    assert.throws(()=>connections.prepare({expectedRevision:1,target:'a'}),/STALE/);
    command(bKey,true);
    const held=connections.capture(grantRev);assert(held);assert.equal(connections.stillCurrent(held,grantRev),true);
    const curtain=Promise.withResolvers<void>(); // no actual tool, request, network or native action
    const resultCheck=curtain.promise.then(()=>connections.stillCurrent(held,grantRev));
    command(bKey,false);command(bKey,true);curtain.resolve();
    assert.equal(await resultCheck,false);
    const againA=connections.prepare({expectedRevision:2,target:'a'});
    const c=connections.approve(againA.nonce,receipt(againA)),cKey=toolRevision(c);
    assert.equal(c.revision,3);assert.equal(c.fingerprint,a.fingerprint);assert.notEqual(cKey,aKey);
    assert.equal(connections.capture(grantRev),undefined);assert.equal(connections.stillCurrent(inFlight,grantRev),false);
    db.close();db=undefined;
    scope=undefined;({connections,catalog,command,allows,grantRev}=open());
    assert.equal(connections.snapshot(),undefined);assert.equal(connections.capture(()=>42),undefined);
    scope={...sameScope,occurrence:occurrence+1};assert.equal(connections.snapshot(),undefined);
    scope={...sameScope,release:'other-release'};assert.equal(connections.snapshot(),undefined);
    scope={...sameScope,epoch:4};assert.equal(connections.snapshot(),undefined);
    scope=sameScope;assert.equal(connections.snapshot()?.revision,3);
    assert.equal(connections.stillCurrent(inFlight,grantRev),false,'cold mount cannot receive old in-memory token');
    assert.equal(allows(cKey),false);assert.equal(connections.capture(grantRev),undefined);
    command(cKey,true);assert(connections.capture(grantRev));
    db.exec("UPDATE dormant_mcp_selected SET sealed=json_set(sealed,'$.fingerprint','tampered')");
    assert.equal(connections.snapshot(),undefined);assert.equal(connections.capture(()=>42),undefined);
    console.log(JSON.stringify({dormant:true,network:false,toolCalls:0,nativeReceipts:0,closedTarget:true,
      staleCAS:true,approvalReplayDenied:true,scopeDriftAtomic:true,expiryAtFinalCasDenied:true,grantDoesNotFollow:true,
      abaNoRevive:true,inFlightRevokeAndRegrantDenied:true,coldScopeUnknownOrWrongDenied:true,coldTamperDenied:true}));
  }finally{db?.close();await rm(directory,{recursive:true,force:true});}
});
