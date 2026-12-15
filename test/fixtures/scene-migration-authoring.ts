import type {ResolvedExtensionCandidate} from '../../src/extensions/resolver.ts';
import {loadSceneReviewDescriptors} from '../../extensions/scene-review/server/scene-review-preview-port.ts';
import {sceneDraftAuthoringCatalog,SCENE_DRAFT_ACTIONS} from '../../extensions/scene-review/server/scene-review-draft.ts';
import {sceneArtifactCompilerContracts} from '../../extensions/scene-review/server/stage03-artifacts.ts';

const id='tori.scene-review',revision='1';
const offer=id+'.card.offer',answer=id+'.card.answer';
/** Comparison fixture only. No opening of an extension, action or store. */
export async function reviewedSceneMigrationAuthoring(set:ResolvedExtensionCandidate){
  const [pkg]=set.lock.packages;
  if(set.lock.packages.length!==1||pkg.id!==id||!['1.0.0','1.0.1'].includes(pkg.version)||
     set.modules.length!==6||set.contributions.some(row=>row.extensionId!==id))
    throw Error('TORI_MIGRATION_PACKAGE_UNSUPPORTED');
  const refs=(module:string,document:string,rev:string)=>({module,id:document,revision:rev,extensionId:id});
  const capabilities=set.contributions.filter(row=>row.kind==='capability'&&row.id.endsWith('.effect'));
  if(capabilities.length!==6)throw Error('TORI_MIGRATION_CAPABILITIES_UNSUPPORTED');
  return {
    modules:set.modules,
    workspaceDocuments:[
      refs('declaration/scene-review-ui.yaml',id+'.run','2'),
      refs('declaration/scene-review-brief-ui.yaml',id+'.brief','1'),
      refs('declaration/scene-review-card.yaml',id+'.card','1'),
    ],
    chatActionIds:[offer],staticReads:[],
    catalog:{
      contracts:[
        {id:id+'.start.input',revision,presentationFields:{note:'string'}},
        {id:id+'.answer.input',revision,presentationFields:{questionId:'string',questionRevision:'number',optionId:'string'}},
        {id:id+'.result',revision},
        ...sceneDraftAuthoringCatalog.contracts.map(ref=>({...ref,
          ...(ref.id===SCENE_DRAFT_ACTIONS['draft-start']+'.input'?{presentationFields:{originRunId:'string'}}:
            ref.id===SCENE_DRAFT_ACTIONS['draft-stop']+'.input'?{presentationFields:{originRunId:'string',turnId:'string'}}:{}),
        })),
        ...sceneArtifactCompilerContracts,
        {id:offer+'.input',revision},{id:offer+'.result',revision},
        {id:answer+'.input',revision,presentationFields:{optionId:'string'}},{id:answer+'.result',revision},
      ],
      capabilities:[...capabilities.map(({id,revision})=>({id,revision})),...sceneDraftAuthoringCatalog.capabilities],
      uiExtensions:await loadSceneReviewDescriptors(),
    },
  };
}

type Build=Awaited<ReturnType<typeof import('../../src/host/native-fixture.ts').compileSceneReviewMigrationAuthoring>>['build'];
type GraphInput=Readonly<{
  definition:Build['candidate']['assembly']['workflows'][number]['graph'];
  capabilities:{getCapabilityDescriptor(id:string):unknown};
  contracts:{has(id:string):boolean;isCompatible(a?:string,b?:string):boolean;get(id:string):Readonly<{revision:string}>|undefined};
}>;
/** Uses the real pure VICT graph compiler. The input requires static verified
 * contract revisions and capability descriptors, never executable parsers. */
export function compileReviewedSceneWorkflowIdentities(build:Build,set:ResolvedExtensionCandidate,
  graphCompiler:(input:GraphInput)=>Readonly<{ok:boolean;graph?:Readonly<{id:string;activationVersion:string}>;issues?:unknown}>){
  const refs=new Map(build.candidate.assembly.contractRefs.map(row=>[row.id,{revision:row.revision}]));
  const known=new Map(set.contributions.filter(row=>row.kind==='capability'&&row.id.endsWith('.effect')).map(row=>[row.id,row]));
  const workflows=build.candidate.assembly.workflows;
  if(known.size!==6||workflows.length!==6)throw Error('TORI_MIGRATION_WORKFLOWS_UNSUPPORTED');
  return workflows.map(({actionId,graph})=>{
    const action=build.plan.actions[actionId];
    if(!action||action.kind!=='capability'||graph.edges.length||graph.nodes.length!==1||
       graph.nodes[0]?.capability!==action.capabilityId||!known.has(action.capabilityId))
      throw Error('TORI_MIGRATION_WORKFLOWS_UNSUPPORTED');
    const cap=known.get(action.capabilityId)!;
    if(cap.revision!==action.capabilityRevision||!['read','write'].includes(cap.effect)||
       !refs.has(action.inputContractId)||!refs.has(action.outputContractId))
      throw Error('TORI_MIGRATION_CAPABILITY_DESCRIPTOR_MISMATCH');
    const compiled=graphCompiler({definition:graph,capabilities:{
      getCapabilityDescriptor(key){
        if(key!==cap.id)return;
        return {id:cap.id,revision:cap.revision,effect:cap.effect,inputContractId:action.inputContractId,
          inputRevision:action.inputContractRevision,outputContractId:action.outputContractId,
          outputRevision:action.outputContractRevision,authority:{permissions:[actionId]}};
      },
    },contracts:{has:id=>refs.has(id),get:id=>refs.get(id),isCompatible:(a,b)=>a===undefined||b===undefined||a===b}});
    if(!compiled.ok||!compiled.graph||compiled.graph.id!==graph.id)
      throw Error('TORI_MIGRATION_NATIVE_WORKFLOW_COMPILE_REFUSED');
    return {actionId,graphId:compiled.graph.id,activationVersion:compiled.graph.activationVersion};
  });
}
