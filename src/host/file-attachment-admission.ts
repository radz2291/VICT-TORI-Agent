import * as victMastra from '@victframework/mastra';
import { getProviderConfig, ModelRouterLanguageModel } from '@mastra/core/llm';
import type { TextFileRef, TextFileScope, openScopedTextFiles } from './scoped-text-files.ts';
import type {openScopedPngFiles} from './scoped-png-files.ts';
import type {openScopedPdfFiles} from './scoped-pdf-files.ts';
export type ConversationAttachmentPdfs=Awaited<ReturnType<typeof openScopedPdfFiles>>;
export type FileAttachmentMedia='text'|'png'|'pdf';
export type ConversationAttachmentPngs=Awaited<ReturnType<typeof openScopedPngFiles>>;

export type ConversationAttachmentFiles = Awaited<ReturnType<typeof openScopedTextFiles>>;
export type FileAttachmentConsent = Readonly<{
  mode: 'file-only'|'image-only'|'document-only';
  connectionId: string;
  modelId: 'glm-5.3-flash'|'gpt-4.1-mini';
  settingsRevision: number;
  confirmationId?:string;
}>;
export type ConversationFileSend = Readonly<{
  attachments: readonly TextFileRef[];
  attachmentConsent: FileAttachmentConsent;
}>;

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u;
export const exactFileRoute = Object.freeze({
  routeId: 'mastra-api:zai-coding-plan',
  providerId: 'zai-coding-plan',
  modelId: 'glm-5.3-flash',
  apiProviderId: 'zai-coding-plan.chat',
  endpoint: 'https://api.z.ai/api/coding/paas/v4',
} as const);
export const exactPdfRoute=Object.freeze({
  routeId:'openai-api',providerId:'openai',modelId:'gpt-4.1-mini',
  apiProviderId:'openai.responses',endpoint:'https://api.openai.com/v1',
} as const);
export function pdfAttachmentValidation(){
  const pdf=(victMastra as unknown as Partial<{
    governedPdfFileContextRoute:typeof exactPdfRoute;
    governedPdfFileContext:{mediaType:string;maxEncodedBytes:number};
    snapshotGovernedPdf(source:Uint8Array):Uint8Array|undefined;
  }>);
  const route=pdf.governedPdfFileContextRoute, media=pdf.governedPdfFileContext;
  if(route?.providerId!==exactPdfRoute.providerId||route.modelId!==exactPdfRoute.modelId||
     route.apiProviderId!==exactPdfRoute.apiProviderId||route.endpoint!==exactPdfRoute.endpoint||
     media?.mediaType!=='application/pdf'||media.maxEncodedBytes!==4*1024*1024||
     typeof pdf.snapshotGovernedPdf!=='function')return;
  return {maxEncodedBytes:media.maxEncodedBytes,snapshotGovernedPdf:pdf.snapshotGovernedPdf};
}
export function createExactPdfAttachmentModel(credential:string){
  if(!pdfAttachmentValidation()||!/^sk-[A-Za-z0-9_-]+$/.test(credential))throw Error('TORI_FILE_CONTEXT_UNAVAILABLE');
  return new ModelRouterLanguageModel({
    providerId:exactPdfRoute.providerId,modelId:exactPdfRoute.modelId,apiKey:credential,
    url:exactPdfRoute.endpoint,api:'responses',
  });
}
export function sameCurrentPdf(store:ConversationAttachmentPdfs,scope:TextFileScope,refs:readonly TextFileRef[],current:()=>boolean){
  try{
    const ref=refs[0];
    return refs.length===1&&!!ref&&current()&&store.list({scope,allow:()=>current()}).some(row=>
      row.fileId===ref.fileId&&row.revision===ref.revision&&row.mediaType==='application/pdf'&&row.state==='present')&&current();
  }catch{return false;}
}
export async function readCurrentPdf(store:ConversationAttachmentPdfs,scope:TextFileScope,ref:TextFileRef,signal:AbortSignal,current:()=>boolean){
  const result=await store.readCurrent({scope,signal,allow:(_scope,op)=>op==='read'&&current()},ref);
  if(signal.aborted||!current())return;
  return {fileId:ref.fileId,revision:ref.revision,mediaType:'application/pdf' as const,bytes:result.bytes};
}
/** Initial owner-local provider data policy. Larger files remain usable in Files without model egress. */
export const fileAttachmentContextMaxBytes = 32 * 1024;

export function installedExactFileRoute() {
  const marker=(victMastra as unknown as {governedFileContextRoute?:typeof exactFileRoute}).governedFileContextRoute;
  const installed=getProviderConfig(exactFileRoute.providerId);
  return !!marker && marker.providerId===exactFileRoute.providerId && marker.modelId===exactFileRoute.modelId &&
    marker.apiProviderId===exactFileRoute.apiProviderId && marker.endpoint===exactFileRoute.endpoint &&
    installed?.url===exactFileRoute.endpoint && installed.models.includes(exactFileRoute.modelId);
}

const record=(value:unknown):value is Record<string,unknown>=>
  !!value&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype;
const isId=(value:unknown):value is string=>typeof value==='string'&&uuid.test(value);

export function parseConversationFileSend(attachments:unknown, consent:unknown):ConversationFileSend|undefined {
  if(!Array.isArray(attachments)||!attachments.length||!record(consent)||
     (consent.mode!=='file-only'&&consent.mode!=='image-only'&&consent.mode!=='document-only')||
     (consent.mode==='document-only'?Object.keys(consent).length!==5||!isId(consent.confirmationId):Object.keys(consent).length!==4||'confirmationId' in consent)||
     (consent.mode!=='file-only'&&attachments.length!==1)||!isId(consent.connectionId)||consent.modelId!==(consent.mode==='document-only'?exactPdfRoute.modelId:exactFileRoute.modelId)||typeof consent.settingsRevision!=='number'||
     !Number.isSafeInteger(consent.settingsRevision)||consent.settingsRevision<1)return;
  const seen=new Set<string>();
  const refs:TextFileRef[]=[];
  for(const value of attachments){
    if(!record(value)||Object.keys(value).length!==2||!isId(value.fileId)||!isId(value.revision)||seen.has(value.fileId))return;
    seen.add(value.fileId);
    refs.push(Object.freeze({fileId:value.fileId,revision:value.revision}));
  }
  return Object.freeze({
    attachments:Object.freeze(refs),
    attachmentConsent:Object.freeze({mode:consent.mode,connectionId:consent.connectionId,modelId:consent.modelId,settingsRevision:consent.settingsRevision,
      ...(consent.mode==='document-only'?{confirmationId:consent.confirmationId as string}:{})}),
  });
}

export function installedPngAttachmentRoute(){
  const version=(victMastra as unknown as {governedPngFileContext?:{mediaType:string}}).governedPngFileContext;
  return installedExactFileRoute()&&version?.mediaType==='image/png';
}
export function sameCurrentPng(store:ConversationAttachmentPngs,scope:TextFileScope,refs:readonly TextFileRef[],current:()=>boolean){
  try{
    const ref=refs[0];
    return refs.length===1&&!!ref&&current()&&store.list({scope,allow:()=>current()}).some(row=>
      row.fileId===ref.fileId&&row.revision===ref.revision&&row.mediaType==='image/png'&&row.state==='present')&&current();
  }catch{return false;}
}
export async function readCurrentPng(store:ConversationAttachmentPngs,scope:TextFileScope,ref:TextFileRef,signal:AbortSignal,current:()=>boolean){
  const result=await store.readCurrent({scope,signal,allow:(_scope,op)=>op==='read'&&current()},ref);
  if(signal.aborted||!current())return;
  return {fileId:ref.fileId,revision:ref.revision,mediaType:'image/png' as const,bytes:result.bytes};
}

export function sameFileRefs(a:readonly TextFileRef[], b:readonly TextFileRef[]) {
  return a.length===b.length&&a.every((ref,index)=>ref.fileId===b[index]?.fileId&&ref.revision===b[index]?.revision);
}

export function sameCurrentFiles(
  store:ConversationAttachmentFiles, scope:TextFileScope, refs:readonly TextFileRef[], current:()=>boolean,
) {
  try {
    if(!current()||!refs.length)return false;
    const indexed=new Map(store.list({scope,allow:()=>current()}).map(file=>[file.fileId,file]));
    let bytes=0;
    return refs.every(ref=>{
      const metadata=indexed.get(ref.fileId);
      if(!metadata||metadata.revision!==ref.revision||metadata.bytes===null)return false;
      bytes+=metadata.bytes;
      return bytes<=fileAttachmentContextMaxBytes;
    });
  }catch{return false;}
}

/** The only model constructor for this turn kind. No URL, headers, or wrapped provider summaries. */
export function createExactFileAttachmentModel(credential:string) {
  if(!installedExactFileRoute()||!credential)throw new Error('TORI_FILE_CONTEXT_UNAVAILABLE');
  return new ModelRouterLanguageModel({
    providerId:exactFileRoute.providerId,modelId:exactFileRoute.modelId,apiKey:credential,
  });
}

export async function readCurrentAttachment(
  store:ConversationAttachmentFiles,scope:TextFileScope,ref:TextFileRef,signal:AbortSignal,current:()=>boolean,
) {
  const result=await store.download({scope,signal,allow:(_scope,operation)=>operation==='read'&&current()},ref,'current');
  if(!current()||signal.aborted)return;
  const name=result.metadata.name.toLowerCase();
  const mediaType=name.endsWith('.md')?'text/markdown' as const:name.endsWith('.csv')?'text/csv' as const:'text/plain' as const;
  return {fileId:ref.fileId,revision:ref.revision,mediaType,bytes:result.bytes};
}
