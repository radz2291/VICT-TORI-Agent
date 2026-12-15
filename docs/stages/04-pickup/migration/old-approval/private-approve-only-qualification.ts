// No stock route registration. Only the private host composition can supply its branded closure.
export const qualificationPath='/api/private-qualification/migration-approve-only';
type Request=Readonly<{reviewId:string;digest:string}>;
export type QualificationPort=Readonly<{approveOnly(input:Request,stillOwner:(expectedWorkspacePort:object)=>boolean):Promise<void>}>;
const ports=new WeakSet<QualificationPort>();
export function bindQualification(approveOnly:QualificationPort['approveOnly']){
  const result=Object.freeze({approveOnly});
  ports.add(result);
  return result;
}
export function hasQualification(value:unknown):value is QualificationPort{
  return typeof value==='object'&&value!==null&&ports.has(value as QualificationPort);
}
export function parseQualification(value:unknown):Request|undefined{
  if(!value||typeof value!=='object'||Array.isArray(value))return;
  const r=value as Record<string,unknown>;
  if(Object.keys(r).length!==2||!Object.hasOwn(r,'reviewId')||!Object.hasOwn(r,'digest')||
    typeof r.reviewId!=='string'||!/^[a-z0-9-]{1,64}$/.test(r.reviewId)||
    typeof r.digest!=='string'||!/^v1_[a-f0-9]{64}$/.test(r.digest))return;
  return Object.freeze({reviewId:r.reviewId,digest:r.digest});
}
