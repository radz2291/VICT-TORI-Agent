import {inspectAppAttempt,readAppInspectorTrace,type AppInspectorAttemptLookupResult,
  type AppInspectorAttemptRequest,type AppInspectorModel} from '@victframework/application';
import type {ExecutionStore} from '@victframework/runtime';

export type HealerSelection=Readonly<{
  applicationId:string; releaseVersion:string; occurrence:number; generation:string;
}>;
export type HealerDiagnosis=Readonly<{
  selection:HealerSelection;
  actionKey:string; actionId:string; graphId:string; activationVersion:string; runId:string;
  capabilityId:string; evidenceCode:'VICT_RUNTIME_CAPABILITY_THREW';
}>;
type AuthenticatedDiagnostics=Readonly<{
  /** The trusted host resolves both the operator principal and the exact extension scope before providing these ports. */
  selected():Promise<HealerSelection|undefined>;
  inspect():Promise<AppInspectorModel|undefined>;
  attempt(request:AppInspectorAttemptRequest):Promise<AppInspectorAttemptLookupResult>;
  execution(selection:HealerSelection):Promise<Pick<ExecutionStore,'getRun'|'listEvents'>|undefined>;
}>;
type Stage04RepairReference=Readonly<{candidateId:string;revision:number;kind:'install'|'rollback'}>;
const same=(a:HealerSelection,b:HealerSelection|undefined)=>!!b&&a.applicationId===b.applicationId&&
  a.releaseVersion===b.releaseVersion&&a.occurrence===b.occurrence&&a.generation===b.generation;

/**
 * Healer does not write, run or select directly. It diagnoses one native
 * failed attempt, then can hand a newly authored repair to the existing
 * operator's preparation-only path. Repair, approval and commit remain distinct.
 */
export function createInstalledHealer(ports:AuthenticatedDiagnostics){
  const issued=new WeakSet<HealerDiagnosis>();
  async function diagnose(request:AppInspectorAttemptRequest):Promise<HealerDiagnosis|undefined>{
    const selection=await ports.selected();
    if(!selection||!Number.isSafeInteger(selection.occurrence)||selection.occurrence<1)return;
    const model=await ports.inspect();
    const installed=model?.layers.installed;
    if(!model||model.appId!==selection.applicationId||installed?.state!=='current'||
      installed.releaseVersion!==selection.releaseVersion||installed.generation!==selection.generation||
      model.layers.source.state!=='matched'||model.layers.assembly.state!=='matched')return;
    const proof=await inspectAppAttempt(model,request,ports.attempt);
    if(proof.state!=='observed'||proof.receipt.runStatus!=='not-completed'||!proof.receipt.runId||
      !proof.receipt.activationVersion)return;
    const action=model.entities.find(entity=>entity.key===request.subjectKey&&entity.kind==='action');
    if(!action||action.source.state!=='matched')return;
    const trace=readAppInspectorTrace({state:'allowed',model},action.key,{direction:'downstream'});
    if(trace.state!=='available')return;
    const graph=model.entities.find(entity=>entity.kind==='workflow'&&entity.revision===proof.receipt.activationVersion&&
      trace.nodes.some(node=>node.key===entity.key));
    if(!graph)return;
    const {runId,activationVersion}=proof.receipt;
    const execution=await ports.execution(selection);
    const run=await execution?.getRun(runId);
    if(!execution||!run||run.runId!==runId||run.status!=='failed'||run.mode!=='normal'||run.graphId!==graph.localId||
      run.activationVersion!==activationVersion||run.error?.code!=='VICT_RUNTIME_CAPABILITY_THREW')return;
    const events=await execution.listEvents(runId);
    const failure=events.findLast(event=>{
      if(event.type!=='node.failed'||event.runId!==runId||event.graphId!==run.graphId||event.activationVersion!==activationVersion||
        !event.capabilityId||!event.nodeId||!trace.nodes.some(node=>node.kind==='capability'&&node.localId===event.capabilityId))return false;
      try{
        const payload=JSON.parse(event.payload);
        return payload.error?.code===run.error!.code||payload.code===run.error!.code;
      }catch{return false;}
    });
    if(!failure?.capabilityId||!same(selection,await ports.selected()))return;
    const diagnosis=Object.freeze({selection:Object.freeze({...selection}),actionKey:action.key,actionId:action.localId,
      graphId:run.graphId,activationVersion,runId,capabilityId:failure.capabilityId,
      evidenceCode:'VICT_RUNTIME_CAPABILITY_THREW' as const});
    issued.add(diagnosis);
    return diagnosis;
  }
  async function prepareRepair<R>(diagnosis:HealerDiagnosis,reference:Stage04RepairReference,
    operator:Readonly<{prepare(reference:Stage04RepairReference):Promise<R>}>):Promise<R|undefined>{
    if(!issued.has(diagnosis)||!same(diagnosis.selection,await ports.selected()))return;
    // The operator remains authoritative for the expected base and writes no selection during prepare.
    // Re-read after await: a review on another occurrence is not evidence for this diagnosis.
    const review=await operator.prepare(reference);
    return same(diagnosis.selection,await ports.selected())?review:undefined;
  }
  return Object.freeze({diagnose,prepareRepair});
}
