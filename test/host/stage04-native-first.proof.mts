import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {cpSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {createSqliteAgentControlStores} from '@victframework/store-sqlite';
import {readAppInspectorBriefing,readAppInspectorTrace} from '@victframework/application';
import {startStage02Preview} from '../../src/host/stage02-preview.ts';
import {action,capability,createNativeFirstFixture,extensionId,note,prompt} from '../fixtures/stage04-native-first/adapter.ts';

test('first installed Foundry path: ordinary chat, typed scoped artifact read and denied unbound dispatch', {timeout:45000},async()=>{
  const directory=mkdtempSync(join(tmpdir(),'tori-stage04-native-first-'));
  const receipts:object[]=[], refusions:string[]=[];
  const opts={directory,assetsDir:resolve('var/browser-build'),vaultKey:new Uint8Array(32).fill(19),
    generatedChatCard:{actionId:action},workspaceExtensions:[createNativeFirstFixture(v=>receipts.push(v),c=>refusions.push(c))]};
  const writePackage=join(directory,'write-negative');
  cpSync(new URL('../fixtures/stage04-native-first/',import.meta.url),writePackage,{recursive:true});
  const writeManifest=join(writePackage,'extension.yaml');
  writeFileSync(writeManifest,readFileSync(writeManifest,'utf8').replaceAll('effect: read','effect: write').replace('artifact.native-first.read','artifact.native-first.write'));
  let app=await startStage02Preview({...opts,workspaceExtensions:[createNativeFirstFixture(v=>receipts.push(v),c=>refusions.push(c),'write',writePackage)]});
  let cookie:string;
  async function auth(){
    const r=await fetch(app.server.bootstrapUrl,{redirect:'manual'});
    assert.equal(r.status,303);
    cookie=r.headers.getSetCookie()[0]!.split(';')[0]!;
  }
  const workspace='/api/workspace', settings='/api/environment/extensions';
  async function json(path:string,body?:object,status=200){
    const origin=app.server.origin;
    const response=await fetch(origin+path,{headers:{cookie,origin,'content-type':'application/json'},
      ...(body?{method:'POST',body:JSON.stringify(body)}:{})});
    const value=await response.json();
    assert.equal(response.status,status,JSON.stringify(value));
    return value;
  }
  const settingsCommand=async(command:object)=>json(settings,{...command,expectedRevision:(await json(settings)).revision});
  async function send(){
    const {nativeConversation:{projection:p}}=await json(workspace);
    await json(workspace,{action:'native-conversation',actionId:'tori.conversation.send',release:p.release,
      projectionRevision:p.revision,sessionId:p.sessionId,requestId:randomUUID(),text:prompt});
    for(let i=0;i<80;i++){
      const current=await json(workspace);
      if(current.run?.phase!=='running'&&current.messages.at(-1)?.role==='assistant')return current;
      await new Promise(resolve=>setTimeout(resolve,50));
    }
    assert.fail('Ordinary chat did not settle');
  }
  async function browserSend(){
    const child=spawn('python',['test/fixtures/stage04-native-first/browser.py'],{stdio:['pipe','pipe','pipe']});
    child.stdin.end(JSON.stringify({origin:app.server.origin,cookie,prompt}));
    let stdout='',stderr='';
    child.stdout.on('data',buf=>stdout+=buf.toString());
    child.stderr.on('data',buf=>stderr+=buf.toString());
    await new Promise<void>((ok,reject)=>{
      child.once('error',reject);
      child.once('close',code=>code===0?ok():reject(Error(stderr.split('\n').slice(-14).join('\n'))));
    });
    return JSON.parse(stdout);
  }
  function rows(){
    const db=new DatabaseSync(join(directory,'native-first-proof.sqlite'),{readOnly:true});
    try{return db.prepare('SELECT * FROM artifact ORDER BY workspace').all();}finally{db.close();}
  }
  try{
    await auth();
    const beforeWrite=await json(workspace);
    const report=await json(settings,{kind:'prepare',action:'enable',extensionId,expectedRevision:(await json(settings)).revision},503);
    assert.equal(report.error,'UNAVAILABLE');
    assert.deepEqual((await json(workspace)).nativeConversation.projection.release,beforeWrite.nativeConversation.projection.release);
    assert.equal(rows()[0]?.note,note);
    await app.close();
    app=await startStage02Preview(opts);
    await auth();
    const uninstalled=await send();
    assert.match(uninstalled.messages.at(-1).text,/generated Tori preview response/);
    assert.equal(receipts.length,0);
    const proposed=await settingsCommand({kind:'prepare',action:'enable',extensionId});
    assert.ok(proposed.candidate?.id);
    assert.equal(receipts.length,0);
    await settingsCommand({kind:'approve',candidateId:proposed.candidate.id});
    const {checks,selection}=await (async()=>{
      const stores=createSqliteAgentControlStores({path:join(directory,'extension-releases.sqlite')});
      try{
        const control=stores.control, id=proposed.candidate.id;
        const change=await control.getChangeSet(id);
        assert.equal(change?.status,'committed');
        assert.ok(change.validation&&change.simulation&&change.validation.runId!==change.simulation.runId);
        const checks=await Promise.all([change.validation,change.simulation].map(e=>control.getControlRun(e.runId)));
        assert.deepEqual(checks.map(r=>[r?.kind,r?.outcome,r?.contentHash]),[['validation','passed',change.contentHash],['simulation','passed',change.contentHash]]);
        assert.deepEqual((await control.listChangeSetApprovals(id)).map(x=>x.decision),['approved']);
        assert.equal((await control.listOperationReceipts(id)).length,1);
        const selections=await control.listReleaseSelections(change.base.subjectId);
        assert.equal(selections.filter(x=>x.releaseVersion===proposed.candidate.releaseVersion).length,1);
        return {checks:checks.map(r=>r?.runId),selection:selections.find(x=>x.releaseVersion===proposed.candidate.releaseVersion)!};
      } finally {stores.close();}
    })();
    const model=await app.inspect();
    assert.equal(model?.layers.installed.state,'current');
    assert.equal(model?.layers.source.state,'matched');
    assert.equal(model?.layers.assembly.state,'matched');
    const authModel={state:'allowed' as const,model:model!};
    const briefing=readAppInspectorBriefing(authModel);
    assert.equal(briefing.state,'available');
    const node=model!.entities.find(entity=>entity.kind==='action'&&entity.localId===action);
    assert.equal(node?.source.state,'matched');
    const trace=readAppInspectorTrace(authModel,node!.key,{direction:'downstream'});
    assert.equal(trace.state,'available');
    assert.ok(trace.state==='available'&&trace.nodes.some(x=>x.localId===capability));
    assert.equal(readAppInspectorBriefing({state:'denied'}).state,'denied');
    const completed=process.env.TORI_NATIVE_FIRST_CHROMIUM ? await browserSend() : (await send()).nativeConversation.projection;
    assert.deepEqual(refusions,['NATIVE_DENIED']);
    assert.equal(rows().length,1);
    const [artifact]=rows();
    const [receipt]=receipts as Array<{actionId:string;runId:string;releaseVersion:string;generation:string;runStatus:string}>;
    assert.equal(receipt?.actionId,action);
    assert.equal(receipt?.releaseVersion,selection.releaseVersion);
    assert.ok(completed.release.selectionOccurrence.endsWith(':'+selection.selectionRevision));
    assert.equal(receipt?.runStatus,'completed');
    assert.ok(receipt?.runId);
    assert.equal(artifact?.note,note);
    assert.equal(artifact?.kind,'native-first-note');
    assert.ok(artifact?.workspace);
    assert.equal(model!.layers.installed.state==='current'&&model!.layers.installed.releaseVersion,receipt?.releaseVersion);
    console.log(JSON.stringify({release:receipt?.releaseVersion,generation:receipt?.generation,
      occurrence:completed.release.selectionOccurrence,runId:receipt?.runId,
      structure:model!.structureDigest,trace:trace.state==='available'?trace.nodes.map(x=>[x.kind,x.localId]):[],
      denial:refusions[0],operatorChecks:checks,chromium:!!process.env.TORI_NATIVE_FIRST_CHROMIUM}));
    await settingsCommand({kind:'disable',extensionId});
    const disabled=await send();
    assert.match(disabled.messages.at(-1).text,/generated Tori preview response/);
    assert.equal(rows().length,1);
    await app.close();
    app=await startStage02Preview(opts);
    await auth();
    assert.equal(rows()[0]?.note,note);
    assert.equal(receipts.length,1);
  }finally{
    await app.close();
    rmSync(directory,{recursive:true,force:true,maxRetries:8,retryDelay:75});
  }
});
