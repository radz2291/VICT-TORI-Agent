import {searchCurrentScopedFiles} from './scoped-file-search.ts';
import type {openScopedTextFiles,TextFileRequest,TextFileScope} from './scoped-text-files.ts';
import {TextFileError} from './scoped-text-files.ts';

type Store=Awaited<ReturnType<typeof openScopedTextFiles>>;
export const conversationFileMaxBytes=256*1024;
const invalid=()=>{throw new TextFileError('INVALID_INPUT');};
const same=(a:TextFileScope,b:TextFileScope)=>a.ownerId===b.ownerId&&a.workspaceId===b.workspaceId&&a.conversationId===b.conversationId;
function exact(row:Record<string,unknown>,fields:readonly string[]){
  if(Object.keys(row).length!==fields.length||!fields.every(key=>Object.hasOwn(row,key)))invalid();
}
function bytes(value:unknown){
  if(typeof value!=='string'||/[\uD800-\uDFFF]/u.test(value))return invalid();
  if(value.length>conversationFileMaxBytes||Buffer.byteLength(value)>conversationFileMaxBytes)throw new TextFileError('FILE_TOO_LARGE');
  return Buffer.from(value,'utf8');
}

type RecordedFileLookup=(sessionId:string,turnId:string,ref:{fileId:string;revision:string})=>Promise<boolean>;
export function createConversationFilesPort(store:Store,resolve:(sessionId:string)=>TextFileScope|undefined,recorded?:RecordedFileLookup){
  function request(sessionId:string,active:()=>boolean,signal:AbortSignal):TextFileRequest{
    const scope=active()?resolve(sessionId):undefined;
    if(!scope)throw new TextFileError('NOT_FOUND');
    return {scope,signal,allow(expected,operation){
      const current=active()?resolve(sessionId):undefined;
      return !!current&&same(expected,current)&&operation!=='generate'&&operation!=='read-history';
    }};
  }
  return Object.freeze({
    list(sessionId:string,active:()=>boolean,signal:AbortSignal){
      return {files:store.list(request(sessionId,active,signal))};
    },
    search(value:Record<string,unknown>,active:()=>boolean,signal:AbortSignal){
      exact(value,['sessionId','operation','query']);
      if(value.operation!=='search'||typeof value.sessionId!=='string'||typeof value.query!=='string')return invalid();
      return searchCurrentScopedFiles(store,request(value.sessionId,active,signal),value.query);
    },
    async change(value:Record<string,unknown>,active:()=>boolean,signal:AbortSignal){
      const {sessionId,operation,name,text,fileId,revision}=value;
      if(typeof sessionId!=='string')return invalid();
      const req=request(sessionId,active,signal);
      if(operation==='upload'){
        exact(value,['sessionId','operation','name','text']);
        if(typeof name!=='string')return invalid();
        return {file:await store.create(req,{name,bytes:bytes(text),origin:'upload'})};
      }
      if(typeof fileId!=='string'||typeof revision!=='string')return invalid();
      if(operation==='edit'){
        exact(value,['sessionId','operation','fileId','revision','text']);
        return {file:await store.edit(req,{fileId,revision},bytes(text))};
      }
      if(operation==='remove'){
        exact(value,['sessionId','operation','fileId','revision']);
        return {file:store.remove(req,{fileId,revision})};
      }
      return invalid();
    },
    download(sessionId:string,fileId:string,revision:string,active:()=>boolean,signal:AbortSignal){
      return store.download(request(sessionId,active,signal),{fileId,revision},'current');
    },
    async downloadByReceipt(sessionId:string,turnId:string,fileId:string,revision:string,active:()=>boolean,signal:AbortSignal){
      const base=request(sessionId,active,signal),ref=Object.freeze({fileId,revision});
      const stillCurrent=()=>{
        const current=active()?resolve(sessionId):undefined;
        return !!current&&same(base.scope,current);
      };
      if(!recorded||!/^admitted:[0-9a-f]{64}$/u.test(turnId)||!stillCurrent()||
         !await recorded(sessionId,turnId,ref)||!stillCurrent())throw new TextFileError('NOT_FOUND');
      const result=await store.download({scope:base.scope,signal,
        allow:(scope,operation)=>operation==='read-history'&&same(scope,base.scope)&&stillCurrent()},ref,'history');
      if(!stillCurrent()||!await recorded(sessionId,turnId,ref)||!stillCurrent())throw new TextFileError('NOT_FOUND');
      return result;
    },
  });
}
export type ConversationFilesPort=ReturnType<typeof createConversationFilesPort>;
