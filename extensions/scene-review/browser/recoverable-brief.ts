/** Tab-memory draft only. No repository, browser storage or artifact mutation. */
type Draft=Readonly<{base:number;baseline:string;text:string}>;
const drafts=new Map<string,Draft>();
const key=(sessionId:string,artifactId:string)=>JSON.stringify([sessionId,artifactId]);
export function keepBriefDraft(sessionId:string,artifactId:string,draft:Draft){
  if(draft.text===draft.baseline)drafts.delete(key(sessionId,artifactId));
  else drafts.set(key(sessionId,artifactId),Object.freeze({...draft}));
}
export function recoverBriefDraft(sessionId:string,artifactId:string){
  return drafts.get(key(sessionId,artifactId));
}
export function clearBriefDraft(sessionId:string,artifactId:string){
  drafts.delete(key(sessionId,artifactId));
}
