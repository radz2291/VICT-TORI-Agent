import {
  openScopedWorkspaceFileStore, TextFileError,
  type TextFileRequest, type TextFileRef, type TextFileOperation, type TextFileScope,
} from './scoped-text-files.ts';

export type PdfFileOperation = 'list' | 'upload' | 'read' | 'remove';
export type PdfFileRequest = Readonly<{
  scope: TextFileScope;
  allow: (scope: TextFileScope, operation: PdfFileOperation, file?: TextFileRef) => boolean;
  signal?: AbortSignal;
}>;
export class PdfFileError extends Error {
  readonly code = 'UNSUPPORTED_PDF';
  constructor() { super('UNSUPPORTED_PDF'); this.name='PdfFileError'; }
}

/** Trusted application composition must supply the exact packaged upstream validator.
 * This store does not parse PDF, run document actions, or authorize model egress. */
export type LocalPdfValidation = Readonly<{
  maxEncodedBytes: number;
  snapshotGovernedPdf(source: Uint8Array): Uint8Array | undefined;
}>;

const enabledOperations: ReadonlySet<TextFileOperation> = new Set<PdfFileOperation>(['list','upload','read','remove']);
const requestFor=(request:PdfFileRequest):TextFileRequest=>({
  scope:request.scope,signal:request.signal,
  allow:(scope,operation,ref)=>enabledOperations.has(operation)&&request.allow(scope,operation as PdfFileOperation,ref)===true,
});
const mediaMetadata=<T extends object>(row:T)=>Object.freeze({...row,mediaType:'application/pdf' as const});

/** Owner-local immutable bytes only. root must be distinct from PNG/text stores
 * and must remain under trusted application data, never a web static root. */
export async function openScopedPdfFiles(root: string, validation: LocalPdfValidation) {
  if(!validation || typeof validation.snapshotGovernedPdf!=='function') throw new PdfFileError();
  const {maxEncodedBytes,snapshotGovernedPdf}=validation;
  const store=await openScopedWorkspaceFileStore(root,{maxBytes:maxEncodedBytes},{
    suffix:'.pdf',contentType:'application/pdf',
    nameRule:/^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} ._()-]*\.pdf$/iu,
    validate(bytes) {
      // Validate an owned copy, persist only original bytes, and refuse transforms.
      try {
        const accepted=snapshotGovernedPdf(Buffer.from(bytes));
        return accepted instanceof Uint8Array && bytes.equals(accepted);
      } catch { return false; }
    },
  });
  return Object.freeze({
    async create(request:PdfFileRequest,input:{name:string;bytes:Uint8Array}) {
      try {
        return mediaMetadata(await store.create(requestFor(request),{name:input.name,bytes:input.bytes,origin:'upload'}));
      } catch(error) {
        if(error instanceof TextFileError&&error.code==='UNSUPPORTED_TEXT')throw new PdfFileError();
        throw error;
      }
    },
    list(request:PdfFileRequest) {return store.list(requestFor(request)).map(mediaMetadata);},
    async readCurrent(request:PdfFileRequest,ref:TextFileRef) {
      const data=await store.download(requestFor(request),ref,'current');
      return {...data,metadata:mediaMetadata(data.metadata)};
    },
    remove(request:PdfFileRequest,ref:TextFileRef) {return mediaMetadata(store.remove(requestFor(request),ref));},
    close:store.close,
  });
}
