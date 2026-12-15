import {type openScopedPdfFiles} from './scoped-pdf-files.ts';
import {TextFileError,type TextFileScope} from './scoped-text-files.ts';

const pdfFileMaxBytes=4*1024*1024;
export const pdfUploadBodyLimit=4*Math.ceil(pdfFileMaxBytes/3)+4096;
type Store=Awaited<ReturnType<typeof openScopedPdfFiles>>;
const invalid=()=>{throw new TextFileError('INVALID_INPUT');};
const same=(a:TextFileScope,b:TextFileScope)=>a.ownerId===b.ownerId&&a.workspaceId===b.workspaceId&&a.conversationId===b.conversationId;
function bytes(encoded:unknown){
  if(typeof encoded!=='string'||!encoded||encoded.length%4!==0||encoded.length>4*Math.ceil(pdfFileMaxBytes/3))return invalid();
  // Bounded before decoding; canonical re-encoding rejects junk, whitespace and nonzero pad bits.
  const payload=Buffer.from(encoded,'base64');
  if(!payload.length||payload.toString('base64')!==encoded)return invalid();
  if(payload.byteLength>pdfFileMaxBytes)throw new TextFileError('FILE_TOO_LARGE');
  return payload;
}
export function createConversationPdfPort(store:Store,resolve:(sessionId:string)=>TextFileScope|undefined,
  recorded?:(sessionId:string,turnId:string,ref:{fileId:string;revision:string})=>Promise<boolean>,
  bindRecordedPath?:(sessionId:string)=>undefined|(()=>boolean)){
  function request(sessionId:string,active:()=>boolean,signal:AbortSignal){
    const scope=active()?resolve(sessionId):undefined;
    if(!scope)throw new TextFileError('NOT_FOUND');
    return {scope,signal,allow(expected:TextFileScope){
      const visible=active()?resolve(sessionId):undefined;
      return !!visible&&same(expected,visible);
    }};
  }
  return Object.freeze({
    list(sessionId:string,active:()=>boolean,signal:AbortSignal){
      return {documents:store.list(request(sessionId,active,signal))};
    },
    async change(row:Record<string,unknown>,active:()=>boolean,signal:AbortSignal){
      if(typeof row.sessionId!=='string'||Object.keys(row).length!==4)return invalid();
      const scope=request(row.sessionId,active,signal);
      if(row.operation==='upload'&&typeof row.name==='string'){
        return {document:await store.create(scope,{name:row.name,bytes:bytes(row.base64)})};
      }
      if(row.operation==='remove'&&typeof row.fileId==='string'&&typeof row.revision==='string'){
        return {document:store.remove(scope,{fileId:row.fileId,revision:row.revision})};
      }
      return invalid();
    },
    async downloadByReceipt(sessionId:string,turnId:string,fileId:string,revision:string,active:()=>boolean,signal:AbortSignal){
      const base=request(sessionId,active,signal),ref={fileId,revision};
      // Capture exact native path identity once; never accept a branch from URL input.
      const pathCurrent=bindRecordedPath?.(sessionId);
      const current=()=>{
        const scope=active()&&!signal.aborted&&pathCurrent?.()===true?resolve(sessionId):undefined;
        return !!scope&&same(scope,base.scope);
      };
      if(!recorded||!/^admitted:[0-9a-f]{64}$/u.test(turnId)||!current()||
         !await recorded(sessionId,turnId,ref)||!current())throw new TextFileError('NOT_FOUND');
      // Binary files are immutable; reading current exact revision deliberately
      // withholds any tombstoned upload, including through an old receipt.
      const result=await store.readCurrent({...base,allow:()=>current()},ref).catch(error=>{
        if(error instanceof TextFileError&&error.code==='CONFLICT')throw new TextFileError('NOT_FOUND');
        throw error;
      });
      const stillPresent=()=>current()&&store.list({...base,allow:()=>current()}).some(row=>
        row.fileId===ref.fileId&&row.revision===ref.revision&&row.state==='present');
      return {...result,stillPresent,async recheck(){
        return stillPresent()&&await recorded(sessionId,turnId,ref)&&stillPresent();
      }};
    },
    download(sessionId:string,fileId:string,revision:string,active:()=>boolean,signal:AbortSignal){
      return store.readCurrent(request(sessionId,active,signal),{fileId,revision});
    },
  });
}
export type ConversationPdfPort=ReturnType<typeof createConversationPdfPort>;
