import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { crc32, deflateSync } from 'node:zlib';
import { openScopedPngFiles, isScopedStaticPng, pngFileMaxBytes, type PngFileRequest } from '../../src/host/scoped-png-files.ts';

function chunk(name: string, data: Uint8Array) {
  const body=Buffer.concat([Buffer.from(name,'ascii'),data]);
  const frame=Buffer.alloc(body.length+8);
  frame.writeUInt32BE(data.length);
  body.copy(frame,4);
  frame.writeUInt32BE(crc32(body),frame.length-4);
  return frame;
}
const pixel=Buffer.from([0, 32, 148, 48, 255]);
function png(compressed=deflateSync(pixel), width=1) {
  const header=Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(1,4);
  header[8]=8;
  header[9]=6;
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),chunk('IDAT',compressed),chunk('IEND',Buffer.alloc(0)),
  ]);
}

test('PNG parser accepts complete fictional pixels and rejects text, corrupted CRC, framing and invalid raster limits',()=>{
  const sample=png();
  assert(isScopedStaticPng(sample));
  const badCrc=Buffer.from(sample);
  badCrc[badCrc.length-1]^=1;
  const invalid=[Buffer.from('UTF-8 notes, not an image'),sample.subarray(0,-1),badCrc,
    Buffer.concat([sample,Buffer.from([0])]),png(deflateSync(pixel),4097),
    png(deflateSync(Buffer.from([5,0,0,0,0]))),png(deflateSync(Buffer.alloc(6))),
    png(Buffer.concat([deflateSync(pixel),deflateSync(pixel)])),Buffer.alloc(pngFileMaxBytes+1)];
  for(const bytes of invalid)assert(!isScopedStaticPng(bytes));
});

test('owner-local exact PNG revision survives cold reopen and is denied outside scope or after tombstone',async t=>{
  const root=await mkdtemp(join(tmpdir(),'tori-fictional-png-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const scope={ownerId:'fixture-owner',workspaceId:'fixture-workspace',conversationId:'fixture-chat'};
  const request:PngFileRequest={scope,allow:()=>true};
  const bytes=png();
  let store=await openScopedPngFiles(root);
  try{
    await assert.rejects(store.create(request,{name:'Plot.png',bytes:Buffer.from('not PNG')}),{code:'UNSUPPORTED_IMAGE'});
    await assert.rejects(store.create(request,{name:'Plot.txt',bytes}));
    assert.deepEqual(store.list(request),[]);
    const first=await store.create(request,{name:'Plot.png',bytes});
    const replacement=await store.create(request,{name:'Plot.png',bytes});
    assert.notEqual(first.fileId,replacement.fileId);
    assert.equal(first.mediaType,'image/png');
    store.close();
    store=await openScopedPngFiles(root);
    const read=await store.readCurrent(request,first);
    assert.deepEqual(read.bytes,bytes);
    assert.equal(read.metadata.revision,first.revision);
    for(const key of ['ownerId','workspaceId','conversationId'] as const){
      const outside={...request,scope:{...scope,[key]:'fixture-outside'}};
      assert.deepEqual(store.list(outside),[]);
      await assert.rejects(store.readCurrent(outside,first),{code:'NOT_FOUND'});
    }
    await assert.rejects(store.readCurrent(request,{fileId:first.fileId,revision:'88888888-8888-4888-8888-888888888888'}),{code:'CONFLICT'});
    let reads=0;
    const revoked={...request,allow:()=>++reads===1};
    await assert.rejects(store.readCurrent(revoked,first));
    assert(reads>1,'the permission is rechecked after reading the bytes');
    store.remove(request,first);
    await assert.rejects(store.readCurrent(request,first));
    assert.deepEqual((await store.readCurrent(request,replacement)).bytes,bytes);
  } finally {store.close();}
});
