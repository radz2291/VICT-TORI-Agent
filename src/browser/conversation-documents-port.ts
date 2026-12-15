import type {DraftFileAttachment} from './port';
export type PdfFileView=Readonly<DraftFileAttachment&{bytes:number;mediaType:'application/pdf'}>;
export const pdfFileSizeLimit=4*1024*1024;
export const pdfDownloadUrl=(sessionId:string,ref:DraftFileAttachment)=>
  '/api/environment/documents/download?'+new URLSearchParams({sessionId,fileId:ref.fileId,revision:ref.revision});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
export function createConversationDocumentsPort(disconnect:()=>void){
  async function request(signal:AbortSignal,body?:object,sessionId?:string){
    const path='/api/environment/documents'+(sessionId?'?'+new URLSearchParams({sessionId}):'');
    const response=await fetch(path,{signal,credentials:'same-origin',cache:'no-store',
      ...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
    if(response.status===401)disconnect();
    if(!response.ok)throw new Error(response.status===422?'UNSUPPORTED_PDF':'PDF_FILE_UNAVAILABLE');
    return await response.json();
  }
  function document(value:any):PdfFileView{
    if(!value||typeof value.fileId!=='string'||!uuid.test(value.fileId)||typeof value.revision!=='string'||!uuid.test(value.revision)||
       typeof value.name!=='string'||!value.name.toLowerCase().endsWith('.pdf')||/[\/\\\p{Cc}]/u.test(value.name)||
       value.mediaType!=='application/pdf'||!Number.isSafeInteger(value.bytes)||value.bytes<=0||value.bytes>pdfFileSizeLimit)
      throw new Error('PDF_FILE_UNAVAILABLE');
    return {fileId:value.fileId,revision:value.revision,name:value.name,mediaType:value.mediaType,bytes:value.bytes};
  }
  return Object.freeze({
    async list(sessionId:string,signal:AbortSignal){
      const view=await request(signal,undefined,sessionId);
      if(!Array.isArray(view?.documents))throw new Error('PDF_FILE_UNAVAILABLE');
      return view.documents.map(document) as PdfFileView[];
    },
    async upload(sessionId:string,file:File,signal:AbortSignal){
      if(!file.name.toLowerCase().endsWith('.pdf')||file.size<=0||file.size>pdfFileSizeLimit)throw new Error('UNSUPPORTED_PDF');
      const bytes=new Uint8Array(await file.arrayBuffer());
      signal.throwIfAborted();
      let binary='';
      for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
      return document((await request(signal,{sessionId,operation:'upload',name:file.name,base64:btoa(binary)}))?.document);
    },
    async remove(sessionId:string,ref:DraftFileAttachment,signal:AbortSignal){
      await request(signal,{sessionId,operation:'remove',fileId:ref.fileId,revision:ref.revision});
    },
  });
}
export type ConversationDocumentsPort=ReturnType<typeof createConversationDocumentsPort>;
