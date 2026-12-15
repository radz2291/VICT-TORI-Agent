import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openScopedPdfFiles, type LocalPdfValidation, type PdfFileRequest } from '../../src/host/scoped-pdf-files.ts';

/** Real classic-xref, no-content PDF. No scripts, embeds, streams or external resources. */
function staticPdf() {
  const pieces=['%PDF-1.4\n'];
  const entries=['0000000000 65535 f \n'];
  const objects=[
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 10 10] >>',
  ];
  objects.forEach((object,index)=>{
    entries.push(String(pieces.join('').length).padStart(10,'0')+' 00000 n \n');
    pieces.push(`${index+1} 0 obj\n${object}\nendobj\n`);
  });
  const xrefOffset=pieces.join('').length;
  pieces.push('xref\n0 4\n',...entries,`trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);
  return Buffer.from(pieces.join(''),'ascii');
}
const data=staticPdf();
const fixtureValidation: LocalPdfValidation={
  maxEncodedBytes:4096,
  // Tests the storage seam without using an unpublished VICT package.
  // This exact-value fixture oracle is not a parser or production fallback.
  snapshotGovernedPdf(bytes) {return data.equals(bytes)?Buffer.from(bytes):undefined;},
};
const scope={ownerId:'fixture-owner',workspaceId:'fixture-workspace',conversationId:'fixture-chat'};
const request:PdfFileRequest={scope,allow:()=>true};

test('scoped PDF store requires a validator and admits exact immutable bytes only',async t=>{
  const root=await mkdtemp(join(tmpdir(),'tori-fictional-pdf-intake-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  await assert.rejects(openScopedPdfFiles(root,undefined as never),{code:'UNSUPPORTED_PDF'});
  const transformed=await openScopedPdfFiles(root,{
    ...fixtureValidation,snapshotGovernedPdf:bytes=>{bytes[0]=0;return bytes;},
  });
  try{
    await assert.rejects(transformed.create(request,{name:'Page.pdf',bytes:data}),{code:'UNSUPPORTED_PDF'});
    assert.deepEqual(transformed.list(request),[]);
  }finally{transformed.close();}
  let validatorCalls=0;
  const store=await openScopedPdfFiles(root,{
    ...fixtureValidation,snapshotGovernedPdf(bytes){validatorCalls++;return fixtureValidation.snapshotGovernedPdf(bytes);},
  });
  try {
    await assert.rejects(store.create(request,{name:'Page.pdf',bytes:Buffer.alloc(4097)}),{code:'FILE_TOO_LARGE'});
    await assert.rejects(store.create(request,{name:'Page.txt',bytes:data}),{code:'UNSUPPORTED_PDF'});
    assert.equal(validatorCalls,0);
    for(const bytes of [Buffer.from('Plain UTF-8 notes'),data.subarray(0,-6),Buffer.from('89504e470d0a1a0a','hex')]){
      await assert.rejects(store.create(request,{name:'Page.pdf',bytes}),{code:'UNSUPPORTED_PDF'});
    }
    assert.equal(validatorCalls,3);
    assert.deepEqual(store.list(request),[]);
    const file=await store.create(request,{name:'Page.pdf',bytes:data});
    const read=await store.readCurrent(request,file);
    assert.deepEqual(read.bytes,data);
    assert.equal(read.metadata.mediaType,'application/pdf');
    assert.equal(read.headers['Content-Type'],'application/pdf');
    assert.equal(read.headers['Cache-Control'],'private, no-store');
    assert.match(read.headers['Content-Disposition'],/^attachment;/);
  }finally{store.close();}
});

test('scoped PDF reads remain permission-checked across cold reopen, wrong scope/revision and tombstone',async t=>{
  const root=await mkdtemp(join(tmpdir(),'tori-fictional-pdf-cold-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  let store=await openScopedPdfFiles(root,fixtureValidation);
  try{
    const first=await store.create(request,{name:'Memo.pdf',bytes:data});
    const second=await store.create(request,{name:'Memo.pdf',bytes:data});
    assert.notEqual(first.fileId,second.fileId);
    store.close();
    store=await openScopedPdfFiles(root,fixtureValidation);
    assert.deepEqual((await store.readCurrent(request,first)).bytes,data);
    for(const key of ['ownerId','workspaceId','conversationId'] as const) {
      const outsider={...request,scope:{...scope,[key]:'fixture-outside'}};
      assert.deepEqual(store.list(outsider),[]);
      await assert.rejects(store.readCurrent(outsider,first),{code:'NOT_FOUND'});
    }
    await assert.rejects(store.readCurrent(request,{fileId:first.fileId,revision:'88888888-8888-4888-8888-888888888888'}),{code:'CONFLICT'});
    let reads=0;
    await assert.rejects(store.readCurrent({...request,allow:()=>++reads===1},first),{code:'DENIED'});
    assert(reads>1);
    store.remove(request,first);
    await assert.rejects(store.readCurrent(request,first));
    assert.deepEqual((await store.readCurrent(request,second)).bytes,data);
  } finally {store.close();}
});
