export interface InlineVersionItem {
  readonly messageId:string;
  readonly number:number;
  readonly total:number;
}
export interface InlineVersionView {
  readonly items:readonly InlineVersionItem[];
}
export type InlineVersionCommand = {
  readonly sessionId:string;
  readonly projectionRevision:number;
  readonly release:import('./port').NativeConversationRelease;
  readonly messageId:string;
} & ({readonly operation:'save';readonly text:string;readonly requestId:string} |
  {readonly operation:'previous'|'next'});
