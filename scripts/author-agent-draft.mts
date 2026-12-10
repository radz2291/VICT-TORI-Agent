import assert from 'node:assert/strict';
import {cpSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {createRequire} from 'node:module';
import {basename,dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {addModule,checked,wire} from '@victframework/scaffolder/composite';
import {aiConversationAuthoringDescriptors} from '@victframework/ui-ai-svelte/authoring-metadata';
import {agentDraftButtonDigest,agentDraftCompilerCatalog} from '../src/host/agent-draft-authoring.ts';
import {composerOptionsDescriptor} from '../src/host/composer-options-authoring.ts';
import {modelSelectorAuthoringDescriptor} from '../src/host/model-selector-authoring.ts';
import {conversationCompilerCatalog} from '../src/host/installed-conversation.ts';

export const nativeOptions={
  ...conversationCompilerCatalog,
  contracts:[...conversationCompilerCatalog.contracts,...agentDraftCompilerCatalog.contracts],
  uiExtensions:[...aiConversationAuthoringDescriptors,modelSelectorAuthoringDescriptor,composerOptionsDescriptor,...agentDraftCompilerCatalog.uiExtensions],
};
export const descriptors=nativeOptions.uiExtensions;

const source=fileURLToPath(new URL('../declaration/',import.meta.url));
export function authorDraftMutation({install=false}={}){
  const require=createRequire(import.meta.url);
  const installed=dirname(require.resolve('@victframework/ui-svelte/authoring'));
  const compatibility=JSON.parse(readFileSync(join(installed,'authoring-compatibility.json'),'utf8'));
  assert.ok(compatibility.some((entry:{id:string;revision:string;descriptorDigest:string})=>
    entry.id==='vict.catalog.button'&&entry.revision==='1'&&entry.descriptorDigest===agentDraftButtonDigest));
  const temp=resolve(tmpdir());
  const stage=mkdtempSync(join(temp,'tori-draft-authoring-'));
  if(dirname(resolve(stage))!==temp||!basename(stage).startsWith('tori-draft-authoring-'))throw Error('Unexpected scratch directory');
  try{
    const fragmentFile='declarations/agent-draft.yaml';
    cpSync(join(source,'app.native-candidate.yaml'),join(stage,'app.yaml'));
    for(const name of ['tori.yaml','reviewer.yaml','conversation.yaml'])
      cpSync(join(source,'declarations',name),join(stage,'declarations',name),{force:true,recursive:true});
    const action='tori.agent-draft.save',resource='tori.agent-draft';
    const inputContract='tori.agent-draft.save-input',outputContract='tori.agent-draft.save-result';
    const ref=(state:string)=>({type:'ref',path:'state.'+state});
    const added=addModule(stage,{file:fragmentFile,fragment:{
      id:'agent-draft',
      screens:[{id:'agent-draft-settings',title:'Agent instruction draft',uiDocument:{documentId:'tori.agent-draft',revision:'1'}}],
      actions:[{id:action,revision:'1',kind:'mutation',resourceId:resource,resourceRevision:'1',op:'save-draft',
        inputContractId:inputContract,inputContractRevision:'1',outputContractId:outputContract,outputContractRevision:'1'}],
      resources:[{schema:'vict.resource@1',id:resource,revision:'1',identity:{key:'agentId'},
        fields:[{name:'agentId',type:'string',required:true},{name:'revision',type:'number',required:true},{name:'instructions',type:'string',required:true}],
        mutations:[{op:'save-draft',effect:'write',inputContractId:inputContract,outputContractId:outputContract,permissions:['agent.instructions.draft.write']}],
      }],
      contractRefs:[{id:inputContract,revision:'1'},{id:outputContract,revision:'1'}],
      documents:[{schema:'vict.ui-document@1',id:'tori.agent-draft',revision:'1',root:'save',
        nodes:{save:{id:'save',kind:'component',definitionId:'vict.catalog.button',revision:'1',
          classes:['instruction-primary'],props:{label:ref('label'),disabled:ref('disabled')}}},
        localState:{
          agentId:{key:'agentId',type:'string',initial:''},
          revision:{key:'revision',type:'number',initial:0},
          instructions:{key:'instructions',type:'string',initial:''},
          disabled:{key:'disabled',type:'boolean',initial:true},
          label:{key:'label',type:'string',initial:'Save draft'},
        },
        componentDefinitions:{},styleSources:{},tokens:{},conditions:{},
      }],
      purposes:{['action:'+action]:'Save an owner-authored agent instruction draft at its expected revision without applying it.',
        ['resource:'+resource+'@1']:'Scope the draft-write operation to one agent and the current owner workspace.',
        'screen:agent-draft-settings':'The Tori shell mounts this fragment inside managed Agent Settings, not as a public route.',
        'document:tori.agent-draft@1':'Render the native Save draft control for managed agent settings.'},
    }},nativeOptions);
    const wired=wire(stage,{module:'agent-draft',document:'tori.agent-draft',documentRevision:'1',
      node:'save',action,input:{agentId:ref('agentId'),revision:ref('revision'),instructions:ref('instructions')},
    },nativeOptions);
    const build=checked(stage,nativeOptions);
    const document=build.plan.documentPlans?.['tori.agent-draft@1'];
    assert.ok(document);
    assert.equal(build.plan.actions[action]?.kind,'mutation');
    assert.equal(build.plan.resources[resource]?.mutations?.[0]?.effect,'write');
    assert.deepEqual(document.extensions.map(x=>x.extensionId+'@'+x.revision),['vict.catalog.button@1']);
    for(const key of ['screen:agent-draft-settings','document:tori.agent-draft@1','action:'+action,'resource:'+resource+'@1'])
      assert.ok(build.sourceEvidence.entries.some(entry=>entry.key===key&&entry.span.file===fragmentFile),key);
    const manifest=readFileSync(join(stage,'app.yaml'));
    const fragment=readFileSync(join(stage,fragmentFile));
    assert.throws(()=>wire(stage,{module:'agent-draft',document:'tori.agent-draft',documentRevision:'1',
      node:'save',action,input:{agentId:ref('agentId'),revision:ref('instructions'),instructions:ref('instructions')},replace:true,
    },nativeOptions));
    assert.deepEqual(readFileSync(join(stage,fragmentFile)),fragment);
    const candidates=[[join(source,'app.native-agent-draft.yaml'),manifest],[join(source,fragmentFile),fragment]] as const;
    for(const [file,bytes] of candidates){
      if(install)writeFileSync(file,bytes,{flag:'wx'});
      else assert.deepEqual(readFileSync(file),bytes);
    }
    return {added,wired,applicationVersion:build.plan.applicationVersion,sourceEvidence:build.sourceEvidence.entries.filter(entry=>entry.span.file===fragmentFile).map(entry=>entry.key)};
  }finally{rmSync(stage,{recursive:true,force:true});}
}
if(process.argv.includes('--verify')||process.argv.includes('--install-new'))
  console.log(authorDraftMutation({install:process.argv.includes('--install-new')}));
