import { crc32, inflateSync } from 'node:zlib';
import {
  openScopedWorkspaceFileStore, TextFileError,
  type TextFileRequest, type TextFileRef, type TextFileOperation, type TextFileScope,
} from './scoped-text-files.ts';

export const pngFileMaxBytes = 4 * 1024 * 1024;
const pngPixelLimit = 4_194_304;
const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const channels: Readonly<Record<number, number>> = Object.freeze({0:1, 2:3, 3:1, 4:2, 6:4});

/** Static, noninterlaced, 8-bit PNG v1. Check full framing, CRC, and bounded
 * decompression before admitting any bytes, rather than trusting MIME or filename.
 * This is not a substitute for any image/route-specific model-egress policy. */
export function isScopedStaticPng(value: Uint8Array): boolean {
  if (!(value instanceof Uint8Array) || value.byteLength > pngFileMaxBytes) return false;
  const bytes = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  if (!bytes.subarray(0, 8).equals(signature)) return false;
  let width=0,height=0,color=-1,palette=0,offset=8,idatClosed=false,seenData=false,ended=false;
  const image: Buffer[]=[];
  try {
    while (offset+12 <= bytes.length) {
      const length=bytes.readUInt32BE(offset);
      if(length>bytes.length-offset-12)return false;
      const start=offset+8,end=start+length,type=bytes.toString('latin1',offset+4,start);
      if(!/^[A-Za-z]{2}[A-Z][A-Za-z]$/u.test(type) ||
          crc32(bytes.subarray(offset+4,end))!==bytes.readUInt32BE(end))return false;
      const data=bytes.subarray(start,end);
      if(offset===8&&type!=='IHDR')return false;
      if(seenData&&type!=='IDAT')idatClosed=true;
      switch(type){
        case 'IHDR':
          if(offset!==8||length!==13)return false;
          width=data.readUInt32BE(0);height=data.readUInt32BE(4);color=data[9];
          if(!width||!height||width>4096||height>4096||height>Math.floor(pngPixelLimit/width)||
            data[8]!==8||!channels[color]||data[10]!==0||data[11]!==0||data[12]!==0)return false;
          break;
        case 'PLTE':
          if(palette||seenData||color===0||color===4||!length||length>768||length%3!==0)return false;
          palette=length/3;
          break;
        case 'IDAT':
          if(idatClosed||(color===3&&!palette))return false;
          if(length)image.push(data);
          seenData=true;
          break;
        case 'IEND':
          if(length||!image.length||end+4!==bytes.length)return false;
          ended=true;
          break;
        case 'acTL': case 'fcTL': case 'fdAT': // animation is outside the qualified single-image lane
        case 'zTXt': case 'iTXt': case 'iCCP': // no additional compressed payloads
          return false;
        default:
          if(type[0]===type[0].toUpperCase())return false; // unknown critical chunk
      }
      offset=end+4;
      if(ended)break;
    }
    if(!ended)return false;
    const stride=width*channels[color]+1, expected=stride*height;
    const compressed=Buffer.concat(image);
    const decoded=inflateSync(compressed,{info:true,maxOutputLength:expected}) as unknown as {
      buffer: Buffer; engine: {bytesWritten:number};
    };
    if(decoded.buffer.length!==expected||decoded.engine.bytesWritten!==compressed.length)return false;
    for(let i=0;i<expected;i+=stride)if(decoded.buffer[i]>4)return false;
    return true;
  } catch { return false; }
}

export type PngFileOperation = 'list' | 'upload' | 'read' | 'remove';
export type PngFileRequest = Readonly<{
  scope: TextFileScope;
  allow: (scope: TextFileScope, operation: PngFileOperation, file?: TextFileRef) => boolean;
  signal?: AbortSignal;
}>;
export class PngFileError extends Error {
  readonly code: 'UNSUPPORTED_IMAGE';
  constructor(){super('UNSUPPORTED_IMAGE');this.name='PngFileError';this.code='UNSUPPORTED_IMAGE';}
}

const enabledOperations: ReadonlySet<TextFileOperation> = new Set<PngFileOperation>(['list','upload','read','remove']);
const requestFor=(request:PngFileRequest):TextFileRequest=>({
  scope:request.scope,signal:request.signal,
  allow:(scope,operation,ref)=>enabledOperations.has(operation)&&request.allow(scope,operation as PngFileOperation,ref)===true,
});
const mediaMetadata=<T extends object>(row:T)=>Object.freeze({...row,mediaType:'image/png' as const});

/** Host-only, owner-local immutable PNG revisions. A replacement is a fresh
 * file reference; removal tombstones the head. No historical or provider reads. */
export async function openScopedPngFiles(root: string) {
  const store = await openScopedWorkspaceFileStore(root,{maxBytes:pngFileMaxBytes},{
    suffix:'.png',contentType:'image/png',nameRule:/^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} ._()-]*\.png$/iu,
    validate:isScopedStaticPng,
  });
  return Object.freeze({
    async create(request:PngFileRequest,input:{name:string;bytes:Uint8Array}){
      try {
        return mediaMetadata(await store.create(requestFor(request),{name:input.name,bytes:input.bytes,origin:'upload'}));
      } catch(error){
        if(error instanceof TextFileError&&error.code==='UNSUPPORTED_TEXT')throw new PngFileError();
        throw error;
      }
    },
    list(request:PngFileRequest){return store.list(requestFor(request)).map(mediaMetadata);},
    async readCurrent(request:PngFileRequest,ref:TextFileRef){
      const data=await store.download(requestFor(request),ref,'current');
      return {...data,metadata:mediaMetadata(data.metadata)};
    },
    remove(request:PngFileRequest,ref:TextFileRef){return mediaMetadata(store.remove(requestFor(request),ref));},
    close:store.close,
  });
}
