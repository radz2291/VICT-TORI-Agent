import assert from 'node:assert/strict';
import test from 'node:test';
import { APPLICATION_DEFINITION_SCHEMA_V2,APPLICATION_RELEASE_SCHEMA,RESOURCE_DEFINITION_SCHEMA,defineResource,neutralJsonContract } from '@victframework/sdk';
import { createInMemoryStores,createRuntime,readDescriptionActivation,readDescriptionDefault } from '@victframework/runtime';
import { compileApplication,createInMemoryApplicationData,createNativeApplicationHost,projectApplicationDescription } from '@victframework/application';

async function mounted(effect){
  const appId='tori.qualification.owner-delete-native-binding';
  const resourceId='tori.qualification.archived';
  const graphId='tori.qualification.no-effect';
  const stores=createInMemoryStores();
  const runtime=createRuntime({stores,authority:{grants:[]}});
  runtime.registerCapability({id:'tori.qualification.no-op',revision:'1',effect:'read',permissions:[],
    input:neutralJsonContract,output:neutralJsonContract,async invoke(){throw Error('qualification performs no action');}});
  const activated=await runtime.activate({id:graphId,entry:'read',nodes:[{id:'read',capability:'tori.qualification.no-op'}],edges:[]});
  if(!activated.ok)throw Error('could not prepare fixture graph');
  const resource=defineResource({schema:RESOURCE_DEFINITION_SCHEMA,id:resourceId,revision:'1',identity:{key:'id'},
    fields:[{name:'id',type:'string',required:true}],mutations:[{op:'delete',effect,inputContractId:neutralJsonContract.id,permissions:['conversation.delete']}]});
  const actions=[{kind:'mutation',id:'conversation.delete',revision:'1',resourceId,resourceRevision:'1',op:'delete',
    inputContractId:neutralJsonContract.id,inputContractRevision:neutralJsonContract.revision},
  {kind:'capability',id:'tori.qualification.inspect',revision:'1',capabilityId:'tori.qualification.no-op',capabilityRevision:'1',
    inputContractId:neutralJsonContract.id,inputContractRevision:neutralJsonContract.revision,outputContractId:neutralJsonContract.id,outputContractRevision:neutralJsonContract.revision}];
  const compilation=compileApplication({application:{schema:APPLICATION_DEFINITION_SCHEMA_V2,id:appId,revision:'1',
    routes:[{id:'home',path:'/',screenId:'desk'}],screens:[{id:'desk',title:'Qualification',layout:[]}],
    resources:[{resourceId,revision:'1'}],actions},resources:[resource],
    contracts:[{id:neutralJsonContract.id,revision:neutralJsonContract.revision}],capabilities:[{id:'tori.qualification.no-op',revision:'1'}]});
  if(!compilation.ok)throw Error(JSON.stringify(compilation.issues));
  const {plan}=compilation;
  assert.ok(projectApplicationDescription(plan));
  const renderer={id:'tori.qualification.renderer',revision:'1',supportedSurfaceRoles:[],render(){throw Error('not rendered');}};
  const dataAdapter=createInMemoryApplicationData([resource],{contracts:[neutralJsonContract]});
  const host=createNativeApplicationHost({appId,alias:'qualification-owner-delete',graphIds:[graphId],
    async authorize(){return {actor:'fixture',permissions:['conversation.delete']};},
  });
  const publish=()=>host.publish({deploymentRef:'qual-owner-'+effect,plan,renderer,dataAdapter,contracts:[neutralJsonContract],
    workflows:[{actionId:'tori.qualification.inspect',graphId,activationVersion:activated.activationVersion,runtime,catalog:stores.catalog}],
    releaseManifest:{schema:APPLICATION_RELEASE_SCHEMA,applicationId:appId,applicationRevision:'1',applicationVersion:plan.applicationVersion,
      renderer:{id:renderer.id,revision:'1'},dataAdapter:{id:dataAdapter.id,revision:dataAdapter.revision},victCompatibility:'^0.1.0',
      activation:{kind:'reference',activationVersion:activated.activationVersion}},
    runtime:{readSelection:id=>readDescriptionDefault(stores.catalog,id),
      async readActivationIdentity(version){
        const structure=await readDescriptionActivation(stores.catalog,version);
        return structure&&{graphId:structure.graphId,activationVersion:version,structure};
      }},
  },null);
  return {publish,host};
}

test('pinned native VICT release rejects irreversible generic resource mutation even if declaration compiles',async()=>{
  const baseline=await mounted('write');
  assert.ok((await baseline.publish()).releaseVersion);
  assert.equal((await baseline.host.inspect()).ok,true);
  const guarded=await mounted('irreversible');
  await assert.rejects(guarded.publish(),{code:'SOURCE_CONFLICT'});
  assert.equal(guarded.host.current(),undefined);
});
