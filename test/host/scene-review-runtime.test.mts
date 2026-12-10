import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  createInMemoryApplicationData, createNativeApplicationHost, prepareNativeComposedApplicationAssembly,
  type ApplicationRenderer, type NativeApplicationMount, type NativeWorkflowRegistration,
} from '@victframework/application';
import { createRuntime, readDescriptionActivation, readDescriptionDefault } from '@victframework/runtime';
import { checked } from '@victframework/scaffolder/composite';
import { APPLICATION_RELEASE_SCHEMA } from '@victframework/sdk';
import { createSqliteStores } from '@victframework/store-sqlite';
import { createSceneReviewRuntime, SCENE_REVIEW_ACTIONS, type SceneReviewMount } from '../../extensions/scene-review/server/scene-review-runtime.ts';
import { openSceneReviewStore } from '../../extensions/scene-review/server/scene-review-store.ts';

const appId='tori.scene-review-proof';
const deploymentRef='tori-scene-review-proof';
const renderer:ApplicationRenderer={id:'tori.scene-review-headless',revision:'1',supportedSurfaceRoles:[],
  render(){throw new Error('This installed authority test deliberately does not mount the browser.');}};
const actor='tori.scene-review-test', workspace='scene-workspace', session='scene-session';
const source=new URL('../../extensions/scene-review/declaration/scene-review.yaml',import.meta.url);

test('selected VICT actions record a durable typed question and settle one linked answer after reopening both databases',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'tori-scene-review-authority-'));
  let mount:SceneReviewMount|undefined;
  let now=Date.parse('2026-12-10T00:00:00Z');
  let authorized=true;
  const actions:string[]=[];
  writeFileSync(join(directory,'app.yaml'),[
    'format: vict-composite@1','app:',`  id: ${appId}`,'  name: Tori Scene Review authority probe',
    '  revision: "1"','  composition: {}','modules: [home.yaml, scene-review.yaml]','',
  ].join('\n'));
  writeFileSync(join(directory,'home.yaml'),[
    'id: home','routes: [{id: home, path: /, screenId: test}]','screens: [{id: test, title: Authority test, layout: []}]','',
  ].join('\n'));
  copyFileSync(source,join(directory,'scene-review.yaml'));
  const contributionSetDigest='sha256:'+createHash('sha256').update(readFileSync(source)).digest('hex');

  async function boot(occurrence:number){
    const domain=openSceneReviewStore(join(directory,'questions.sqlite'),{now:()=>now,questionLifetimeMs:5_000});
    const stores=createSqliteStores({path:join(directory,'vict-runs.sqlite')});
    try{
      const port=createSceneReviewRuntime({store:domain,current:()=>mount,
        authorizeSession(a,w,s){
          if(authorized&&a===actor&&(w===workspace||w==='other-workspace')&&s===session)
            return {id:s,workspaceId:w,threadId:`thread.${w}.${s}`};
        },
      });
      const refs=(rows:readonly {id:string;revision:string}[])=>rows.map(({id,revision})=>({id,revision}));
      const {candidate,plan}=checked(directory,{contracts:refs(port.contracts),capabilities:refs(port.capabilities)});
      const {assembly}=candidate;
      const workflows:NativeWorkflowRegistration[]=[];
      for(const wf of assembly.workflows){
        const cap=port.capabilities.find(c=>c.id===wf.graph.nodes[0]?.capability);
        assert.ok(cap);
        const runtime=createRuntime({stores,authority:{grants:cap.permissions??[]}});
        runtime.registerCapability(cap);
        const activation=await runtime.activate(wf.graph);
        assert.ok(activation.ok,JSON.stringify(activation));
        workflows.push({actionId:wf.actionId,graphId:wf.graph.id,activationVersion:activation.activationVersion,runtime,catalog:stores.catalog});
      }
      const data=createInMemoryApplicationData([]);
      const base:NativeApplicationMount={deploymentRef,plan,renderer,dataAdapter:data,contracts:port.contracts,workflows,
        releaseManifest:{schema:APPLICATION_RELEASE_SCHEMA,applicationId:appId,applicationRevision:'1',
          applicationVersion:plan.applicationVersion,renderer:{id:renderer.id,revision:renderer.revision},
          dataAdapter:{id:data.id,revision:data.revision},victCompatibility:'^0.1.0',activation:{kind:'policy',selection:'latest'}},
        runtime:{
          readSelection:id=>readDescriptionDefault(stores.catalog,id),
          async readActivationIdentity(version){
            const structure=await readDescriptionActivation(stores.catalog,version);
            return structure&&{graphId:structure.graphId,activationVersion:version,structure};
          },
        },
      };
      const compiled=prepareNativeComposedApplicationAssembly({mount:base,contributionSetDigest,
        declaredAgentProfiles:[],agentActivations:[],schedules:assembly.triggers,contractRefs:assembly.contractRefs,
        capabilityRefs:assembly.capabilityRefs});
      const native=createNativeApplicationHost<{request:Parameters<typeof port.authorizeDispatch>[0]['request'];context:unknown}>({
        appId,alias:deploymentRef,graphIds:workflows.map(w=>w.graphId),
        authorize({request,context}){
          return port.authorizeDispatch({request,context,selectionRevision:occurrence,releaseVersion:mount!.selection.releaseVersion});
        },
      });
      const selection=await native.publish(compiled,null);
      mount={appId,workspaceId:workspace,generation:selection.generation,
        selection:{releaseVersion:selection.releaseVersion,occurrence},
        host:{dispatch(request,context){actions.push(request.actionId);return native.dispatch(request,{request,context});}},
      };
      return {port,native,selection,close:async()=>{mount=undefined;domain.close();await stores.dispose();}};
    }catch(error){domain.close();await stores.dispose();throw error;}
  }

  let host:Awaited<ReturnType<typeof boot>>|undefined;
  try{
    host=await boot(1);
    const start={action:'start',sessionId:session,requestId:'start-1',note:'A fictional harbor scene.'};
    const initial=await host.port.dispatch(actor,workspace,start);
    assert.ok(initial.ok,JSON.stringify(initial));
    assert.deepEqual(actions,[SCENE_REVIEW_ACTIONS.start]);
    const question=(await host.port.read(actor,workspace,session))?.question;
    assert.ok(question);
    assert.equal((await host.port.read(actor,workspace,session))?.run?.id,initial.runId);
    assert.equal(await host.port.read(actor,'other-workspace',session),undefined);
    const oldRelease=host.selection.releaseVersion;
    await host.close();host=undefined;
    host=await boot(1);
    assert.equal(host.selection.releaseVersion,oldRelease);
    assert.deepEqual((await host.port.read(actor,workspace,session))?.question,question);
    const retry=await host.port.dispatch(actor,workspace,start);
    assert.deepEqual(retry,{...initial,replay:true});
    assert.deepEqual(await host.port.dispatch(actor,workspace,{...start,note:'different'}),{ok:false,code:'REQUEST_CONFLICT'});
    assert.deepEqual(actions,[SCENE_REVIEW_ACTIONS.start]);

    const answer={action:'answer',sessionId:session,requestId:'answer-1',questionId:question.id,questionRevision:question.revision,optionId:'keep'};
    assert.deepEqual(await host.port.dispatch(actor,workspace,{...answer,optionId:'arbitrary'}),{ok:false,code:'INVALID_INPUT'});
    assert.deepEqual(await host.port.dispatch(actor,'other-workspace',answer),{ok:false,code:'DENIED'});
    assert.deepEqual(await host.port.dispatch('other-actor',workspace,answer),{ok:false,code:'DENIED'});
    assert.equal((await host.native.dispatch({actionId:SCENE_REVIEW_ACTIONS.answer,generation:host.selection.generation,input:answer},
      {context:{},request:{actionId:SCENE_REVIEW_ACTIONS.answer,generation:host.selection.generation,input:answer}})).ok,false);
    assert.deepEqual(await host.port.dispatch(actor,workspace,{...answer,questionRevision:question.revision+1}),{ok:false,code:'STALE_QUESTION'});
    authorized=false;
    assert.deepEqual(await host.port.dispatch(actor,workspace,answer),{ok:false,code:'DENIED'});
    authorized=true;
    const settled=await host.port.dispatch(actor,workspace,answer);
    assert.ok(settled.ok,JSON.stringify(settled));
    assert.equal(settled.runId,initial.runId);
    assert.notEqual(settled.nativeRunId,initial.nativeRunId);
    assert.equal((await host.port.read(actor,workspace,session))?.run?.state,'completed');
    assert.equal((await host.port.read(actor,workspace,session))?.choice,'keep');
    await host.close();host=undefined;
    host=await boot(1);
    const count=actions.length;
    assert.deepEqual(await host.port.dispatch(actor,workspace,answer),{...settled,replay:true});
    assert.equal(actions.length,count);
    assert.deepEqual(await host.port.dispatch(actor,workspace,{...answer,requestId:'answer-2'}),{ok:false,code:'QUESTION_CLOSED'});

    assert.ok((await host.port.dispatch(actor,workspace,{...start,requestId:'start-2'})).ok);
    const q2=(await host.port.read(actor,workspace,session))?.question;
    assert.ok(q2);
    now+=5_001;
    assert.deepEqual(await host.port.dispatch(actor,workspace,{...answer,requestId:'expired',questionId:q2.id,questionRevision:q2.revision}),{ok:false,code:'EXPIRED'});
    assert.equal((await host.port.read(actor,workspace,session))?.run?.state,'expired');

    assert.ok((await host.port.dispatch(actor,workspace,{...start,requestId:'start-3'})).ok);
    const q3=(await host.port.read(actor,workspace,session))?.question;
    assert.ok(q3);
    await host.close();host=undefined;
    host=await boot(2);
    assert.equal((await host.port.read(actor,workspace,session))?.question,undefined);
    assert.deepEqual(await host.port.dispatch(actor,workspace,{...answer,requestId:'stale-release',questionId:q3.id,questionRevision:q3.revision}),{ok:false,code:'NOT_FOUND'});
  }finally{
    await host?.close();
    rmSync(directory,{recursive:true,force:true});
  }
});
