import type {ApplicationReleaseRecord,ReleaseSelectionRecord} from '@victframework/runtime';

type SelectionProof=Readonly<{
  applicationId:string;
  applicationVersion:string;
  releaseVersion:string;
  compositionVersion:string;
  selectionRevision:number;
  generation:string;
}>;
type DurableSource=Readonly<{
  getSelectedRelease(applicationId:string):Promise<ApplicationReleaseRecord|undefined>;
  listReleaseSelections(applicationId:string):Promise<readonly ReleaseSelectionRecord[]>;
}>;
type MountedIdentity=Readonly<Omit<SelectionProof,'selectionRevision'>>;
type Attachment=Readonly<{
  // Captured only after the installer attached this generation to this durable
  // VICT selection occurrence. An identical release can be selected again.
  expected:SelectionProof;
  durable:DurableSource;
  readMounted:()=>MountedIdentity|undefined;
}>;

const latest=(selections:readonly ReleaseSelectionRecord[], appId:string)=>
  selections.filter(row=>row.applicationId===appId).reduce<ReleaseSelectionRecord|undefined>(
    (front,row)=>!front||row.selectionRevision>front.selectionRevision?row:front,undefined,
  );

/**
 * Credential-free read-side gate for Settings and extension eligibility.
 * Cannot approve an extension, move a release pointer or authorize a run.
 * The VICT authority must independently fence occurrence and actor at dispatch.
 */
export async function readExtensionSelection(input:Attachment){
  const expected=input.expected;
  const matchesMounted=()=>{
    const mounted=input.readMounted();
    return !!mounted&&mounted.applicationId===expected.applicationId&&
      mounted.applicationVersion===expected.applicationVersion&&mounted.releaseVersion===expected.releaseVersion&&
      mounted.compositionVersion===expected.compositionVersion&&mounted.generation===expected.generation;
  };
  const currentOccurrence=async()=>latest(
    await input.durable.listReleaseSelections(expected.applicationId),expected.applicationId,
  );
  const matchesOccurrence=(row:ReleaseSelectionRecord|undefined)=>!!row&&
    row.releaseVersion===expected.releaseVersion&&row.selectionRevision===expected.selectionRevision;
  if(!matchesMounted()||!matchesOccurrence(await currentOccurrence()))return {state:'unavailable'} as const;
  const selected=await input.durable.getSelectedRelease(expected.applicationId);
  if(!selected||selected.applicationId!==expected.applicationId||selected.releaseVersion!==expected.releaseVersion||
    selected.applicationVersion!==expected.applicationVersion||selected.activationBinding!==expected.compositionVersion||
    !matchesOccurrence(await currentOccurrence())||!matchesMounted()){
    return {state:'unavailable'} as const;
  }
  return {state:'available',selection:Object.freeze({...expected})} as const;
}
