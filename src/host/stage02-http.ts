import type {Stage02ErrorCode,Stage02Intent,Stage02Port} from '../browser/stage02-port.ts';
export type {Stage02Port};

export class Stage02Error extends Error {
  readonly code:Stage02ErrorCode;
  constructor(code:Stage02ErrorCode){
    super('Stage 02 request not accepted');
    this.code=code;
  }
}
const id=(input:unknown):input is string=>typeof input==='string'&&/^[a-z0-9][a-z0-9.-]{0,127}$/.test(input);
export function parseStage02Intent(input:unknown):Stage02Intent|undefined{
  if(!input||typeof input!=='object'||Array.isArray(input))return;
  const row=input as Record<string,unknown>;
  const count=Object.keys(row).length;
  if(!Number.isSafeInteger(row.expectedRevision)||Number(row.expectedRevision)<0)return;
  const expectedRevision=row.expectedRevision as number;
  if(count===4&&row.kind==='prepare'&&id(row.extensionId)&&
    (row.action==='enable'||row.action==='remove'||row.action==='upgrade'))return {kind:row.kind,expectedRevision,
      extensionId:row.extensionId,action:row.action};
  if(count===3&&(row.kind==='approve'||row.kind==='withdraw')&&id(row.candidateId))
    return {kind:row.kind,expectedRevision,candidateId:row.candidateId};
  if(count===3&&(row.kind==='pause'||row.kind==='resume'||row.kind==='run'||row.kind==='disable'||row.kind==='reenable')&&id(row.extensionId))
    return {kind:row.kind,expectedRevision,extensionId:row.extensionId};
}
