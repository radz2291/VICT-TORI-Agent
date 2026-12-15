import type {DraftFileAttachment} from './port';
export type PngFileView=Readonly<DraftFileAttachment&{bytes:number;mediaType:'image/png'}>;
export const pngFileSizeLimit=4*1024*1024;
export const pngDownloadUrl=(sessionId:string,ref:DraftFileAttachment)=>
  '/api/environment/images/download?'+new URLSearchParams({sessionId,fileId:ref.fileId,revision:ref.revision});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
export function createConversationImagesPort(disconnect:()=>void){
  async function request(signal:AbortSignal,body?:object,sessionId?:string){
    const path='/api/environment/images'+(sessionId?'?'+new URLSearchParams({sessionId}):'');
    const response=await fetch(path,{signal,credentials:'same-origin',cache:'no-store',
      ...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
    if(response.status===401)disconnect();
    if(!response.ok)throw new Error(response.status===422?'UNSUPPORTED_PNG':'PNG_FILE_UNAVAILABLE');
    return await response.json();
  }
  function image(value:any):PngFileView{
    if(!value||typeof value.fileId!=='string'||!uuid.test(value.fileId)||typeof value.revision!=='string'||!uuid.test(value.revision)||
       typeof value.name!=='string'||!value.name.toLowerCase().endsWith('.png')||/[\/\\\p{Cc}]/u.test(value.name)||
       value.mediaType!=='image/png'||!Number.isSafeInteger(value.bytes)||value.bytes<=0||value.bytes>pngFileSizeLimit)
      throw new Error('PNG_FILE_UNAVAILABLE');
    return {fileId:value.fileId,revision:value.revision,name:value.name,mediaType:value.mediaType,bytes:value.bytes};
  }
  return Object.freeze({
    async list(sessionId:string,signal:AbortSignal){
      const view=await request(signal,undefined,sessionId);
      if(!Array.isArray(view?.images))throw new Error('PNG_FILE_UNAVAILABLE');
      return view.images.map(image) as PngFileView[];
    },
    async upload(sessionId:string,file:File,signal:AbortSignal){
      if(!file.name.toLowerCase().endsWith('.png')||file.size<=0||file.size>pngFileSizeLimit)throw new Error('UNSUPPORTED_PNG');
      const bytes=new Uint8Array(await file.arrayBuffer());
      signal.throwIfAborted();
      let binary='';
      for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
      return image((await request(signal,{sessionId,operation:'upload',name:file.name,base64:btoa(binary)}))?.image);
    },
    async remove(sessionId:string,ref:DraftFileAttachment,signal:AbortSignal){
      await request(signal,{sessionId,operation:'remove',fileId:ref.fileId,revision:ref.revision});
    },
  });
}
export type ConversationImagesPort=ReturnType<typeof createConversationImagesPort>;
