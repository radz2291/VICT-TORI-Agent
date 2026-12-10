import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {stringify} from 'yaml';
import {defineContract,neutralJsonContract} from '@victframework/sdk';
import {createInMemoryStores,createRuntime,readDescriptionActivation,readDescriptionDefault} from '@victframework/runtime';
import {createDeterministicOfflineModel,OFFLINE_MODEL_ID,OFFLINE_MODEL_PROVIDER,sanitizeCapabilityToolName} from '@victframework/mastra';
import {openOwnerConfiguredNativeConversation,type NativeWorkspaceExtensionCandidate,type NativeWorkspaceExtensions} from '../../src/host/native-fixture.ts';
import {createWorkspacePorts} from '../../src/host/workspace-projection.ts';

test('ordinary admitted VICT–Mastra tool offer cannot survive disable plus re-enable mid-turn', {timeout:30_000},async()=>{
  const directory=mkdtempSync(join(tmpdir(),'tori-card-admission-'));
  const actionId='fixture.example.choice.offer',graphId='fixture.example.choice.workflow',capabilityId='fixture.example.choice.read';
  const routeId='fixture.adapter',modeId='fixture',grant='extension.read',marker={};
  const hold=Promise.withResolvers<void>(),entered=Promise.withResolvers<void>();
  let epoch=1,enabled=true,holdFirst=true,modelOffers=0;
  let captured:NativeWorkspaceExtensionCandidate|undefined,approved:string|undefined;
  let workspace:Awaited<ReturnType<typeof openOwnerConfiguredNativeConversation>>|undefined;
  const accepted:string[]=[];
  const actualRead:string[]=[];
  const modelInput=defineContract<{note:string}>({
    id:'fixture.example.choice.model-input',revision:'1',expected:'A fictional note',
    descriptiveJsonSchema:{type:'object',properties:{note:{type:'string'}},required:['note'],additionalProperties:false},
    parse(value){
      if(value&&typeof value==='object'&&Object.keys(value).length===1&&'note' in value&&typeof value.note==='string'&&value.note.trim())
        return {ok:true,value:{note:value.note}};
      return {ok:false,issues:[{code:'invalid_type',path:'$',message:'Expected a fictional note.'}]};
    },
  });
  const refs=[{id:neutralJsonContract.id,revision:neutralJsonContract.revision}];
  const extensions:NativeWorkspaceExtensions={
    modules:[{extensionId:'fixture.example',path:'fixture.yaml',source:stringify({
      id:'example-choice',
      actions:[{id:actionId,revision:'1',kind:'capability',capabilityId,capabilityRevision:'1',
        inputContractId:neutralJsonContract.id,inputContractRevision:neutralJsonContract.revision,
        outputContractId:neutralJsonContract.id,outputContractRevision:neutralJsonContract.revision}],
      workflows:[{id:graphId,revision:'1',actionId,agent:{id:'tori',revision:'1'},
        graph:{id:graphId,entry:'offer',nodes:[{id:'offer',capability:capabilityId}],edges:[]}}],
      contractRefs:refs,capabilityRefs:[{id:capabilityId,revision:'1'}],
    })}],
    catalog:{contracts:refs,capabilities:[{id:capabilityId,revision:'1'}]},contracts:[neutralJsonContract],
    contributionSetDigest:'sha256:'+'a'.repeat(64),
    chatTools:[{actionId,description:'Offer the registered fictional scene choice.',input:modelInput,
      admissionEpoch:()=>enabled?String(epoch):undefined,modelRouteSupported:route=>route.routeId===routeId,
      async eligible(){return enabled;},
      async invoke(subject,input){
        modelOffers++;
        const m=workspace?.extensionNative;
        assert.ok(m);
        assert.ok(subject.epoch);
        const r=await m.host.dispatch({actionId,generation:m.selection.generation,input},marker);
        assert.ok(r.ok,JSON.stringify(r));
        if(holdFirst){holdFirst=false;entered.resolve();await hold.promise;}
        return r;
      },
      acceptResult(subject,result){assert.ok(result.ok);accepted.push(subject.turnId);return {offered:true};},
    }],
    async prepareWorkflows(build){
      const stores=createInMemoryStores();
      const runtime=createRuntime({stores,authority:{grants:[grant]}});
      runtime.registerCapability({id:capabilityId,revision:'1',effect:'read',permissions:[grant],input:neutralJsonContract,
        output:neutralJsonContract,invoke(value){
          const valid=modelInput.parse(value);
          assert.ok(valid.ok);
          actualRead.push(valid.value.note);return {prompt:'Choose a version'};
        }});
      const declared=build.candidate.assembly.workflows[0]!;
      const a=await runtime.activate(declared.graph);
      assert.ok(a.ok);
      return {workflows:[{actionId,graphId,activationVersion:a.activationVersion,runtime,catalog:stores.catalog}],runtime:{
        readSelection:g=>readDescriptionDefault(stores.catalog,g),
        async readActivationIdentity(version){
          const structure=await readDescriptionActivation(stores.catalog,version);
          return structure&&{graphId:structure.graphId,activationVersion:version,structure};
        },
      }};
    },
    capturePrepared(c){captured=c;},
    async authorizeSelection(c){return approved===c.releaseVersion?{selectionRevision:1}:undefined;},
    async authorizeDispatch({context}){return context===marker?{actor:'fixture.actor',permissions:[grant]}:undefined;},
  };
  const opts={directory,vaultKey:new Uint8Array(32).fill(2),modeId,extensions,sharedConversation:true,
    experimentalInlineVersionReview:true as const,adapters:[{routeId,providerId:OFFLINE_MODEL_PROVIDER,models:[{id:OFFLINE_MODEL_ID}],
      async probe(){return 'passed' as const;},
      prepare(){return createDeterministicOfflineModel({script:{
        'Old review request.':{kind:'tool-call',toolName:sanitizeCapabilityToolName(actionId),args:{note:'Old scene.'},thenText:'Old review reply stays readable.'},
        'Fresh review request.':{kind:'tool-call',toolName:sanitizeCapabilityToolName(actionId),args:{note:'New scene.'},thenText:'Fresh review arrived.'},
        'Ordinary message while disabled.':{kind:'text',text:'Ordinary reply works.'},
      }});},
    }]};
  try{
    await assert.rejects(openOwnerConfiguredNativeConversation(opts),/TORI_EXTENSION_SELECTION_UNVERIFIED/);
    approved=captured?.releaseVersion;assert.ok(approved);
    workspace=await openOwnerConfiguredNativeConversation(opts);
    const sessions=workspace.sessions(),session=sessions[0]!.id;
    const settings=workspace.providerConnections!;
    const initial=await settings.view();
    const added=await settings.mutate({action:'add',revision:initial.revision,routeId,label:'Generated fixture',modelIds:[OFFLINE_MODEL_ID],secret:'generated-only'});
    const connectionId=added.view.connections[0]!.id;
    const on=await settings.mutate({action:'set-enabled',revision:added.view.revision,connectionId,enabled:true});
    await settings.mutate({action:'set-default',revision:on.view.revision,selection:{connectionId,modelId:OFFLINE_MODEL_ID,modeId,tools:[]}});
    const port=createWorkspacePorts(workspace,{installedConversation:workspace.installedConversation})(session);
    async function submit(text:string,requestId:string){
      const current=(await port.read()).nativeConversation?.projection;
      assert.ok(current);
      assert.equal(await port.dispatchInstalledConversation!({...current,actionId:'tori.conversation.send',text,requestId,
        projectionRevision:current.revision}),true);
    }
    async function waitForText(text:string){
      await new Promise<void>((resolve,reject)=>{
        let release=()=>{};
        const timer=setTimeout(()=>{release();reject(Error('Installed turn did not settle.'));},8_000);
        release=port.subscribe(view=>{
          if(view.run?.phase!=='running'&&view.messages.some(m=>m.role==='assistant'&&m.text===text)){clearTimeout(timer);release();resolve();}
        });
      });
    }
    await submit('Old review request.','old-review');
    const timeout=new AbortController();
    try{await Promise.race([entered.promise,import('node:timers/promises').then(({setTimeout})=>setTimeout(8_000,undefined,{signal:timeout.signal})).then(()=>assert.fail('Tool did not enter.'))]);}
    finally{timeout.abort();}
    enabled=false;epoch=2;enabled=true;epoch=3;
    hold.resolve();
    await waitForText('Old review reply stays readable.');
    assert.equal(modelOffers,1);assert.deepEqual(actualRead,['Old scene.']);assert.deepEqual(accepted,[]);
    await submit('Fresh review request.','fresh-review');
    await waitForText('Fresh review arrived.');
    assert.equal(modelOffers,2);assert.equal(accepted.length,1);
    assert.deepEqual(actualRead,['Old scene.','New scene.']);
    enabled=false;epoch=4;
    await submit('Ordinary message while disabled.','plain-review');
    await waitForText('Ordinary reply works.');
    assert.equal(accepted.length,1);
  }finally{
    hold.resolve();
    await workspace?.close();
    await rm(directory,{recursive:true,force:true,maxRetries:12,retryDelay:40});
  }
});

