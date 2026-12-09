export interface ArchivedDeleteSelection {
  readonly chatId:string;
  readonly archiveRevision:number;
}
export type ArchivedDeleteRequest = ArchivedDeleteSelection & (
  {readonly operation:'prepare'} |
  {readonly operation:'cancel'|'confirm';readonly receiptId:string}
);
export type ArchivedDeleteResult =
  {readonly status:'confirmation-required';readonly title:string;readonly receiptId:string;readonly expiresAt:number} |
  {readonly status:'refused'|'unavailable'|'cancelled'|'deleting'|'deleted'};
export interface ArchivedDeletePort {
  eligible():Promise<readonly ArchivedDeleteSelection[]>;
  request(input:ArchivedDeleteRequest):Promise<ArchivedDeleteResult>;
}
export const archivedDeleteEndpoint='/api/conversation-deletion';
