import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import assert from 'node:assert/strict';import {execFileSync as run} from 'node:child_process';import {createRequire} from 'node:module';
const [target,upstreamTar,publicLock,receipt]=process.argv.slice(2);
if(!target||!upstreamTar||!publicLock||!receipt)throw Error('usage: node materialize-memory-release-manifest.mjs <staged-package-dir> <official-memory.tgz> <b9-pnpm-lock.yaml> <output-receipt.json>');
const sha256=b=>crypto.createHash('sha256').update(b).digest('hex');
const tar=fs.readFileSync(upstreamTar);assert.equal(sha256(tar),'ca828a8f2a006de1525e821cc46c88c78356b882d748af2d71533ce38d0479b1');
const lock=fs.readFileSync(publicLock);assert.equal(sha256(lock),'50a3d1f9dce76a1838399985432bbc5aa2eb53c7f00173034c7d7302cd1aed70');
const require=createRequire(pathToResolveBase(publicLock));
function pathToResolveBase(ab){return path.resolve(ab);}
const yaml=require('yaml');const originalLock=yaml.parse(lock.toString('utf8'));
const zod=originalLock.importers['packages/memory'].dependencies.zod;
assert.deepEqual(zod,{specifier:'catalog:',version:'4.6.7'});assert.equal(originalLock.packages['zod@4.6.7'].resolution.integrity,'sha512-g8W2D2kU6a8untc053fX1uVBKzM7yqAxW/3zwk83+6RyF2+SKOuV+c0wBDhUwzV1PaGapmZH+rmcUzPf+3CGwg==');
const pub=JSON.parse(run('tar',['-xOf',upstreamTar,'package/package.json'],{encoding:'utf8'}));
assert.equal(pub.name,'@mastra/memory');assert.equal(pub.version,'1.43.0-alpha.7');assert.equal(pub.dependencies.zod,'^4.6.7');
const manifest=path.join(target,'package.json'), old=JSON.parse(fs.readFileSync(manifest,'utf8'));
assert.equal(old.name,pub.name);assert.equal(old.license,pub.license);
const next={...old,version:'1.43.0-alpha.7.r0.3',private:true};
const sections=['dependencies','peerDependencies','optionalDependencies','devDependencies'];
const rows=[];
for(const section of sections){
 if(!pub[section]&&!old[section])continue;
 assert.deepEqual(Object.keys(old[section]??{}).sort(),Object.keys(pub[section]??{}).sort(),section);
 next[section]={};
 for(const [name,spec]of Object.entries(pub[section])){
  let output=spec;
  if(name==='@mastra/core'&&(section==='peerDependencies'||section==='devDependencies'))output='1.88.0-alpha.10';
  if(name==='@mastra/schema-compat'&&section==='dependencies')assert.equal(output,'1.4.3-alpha.0');
  assert.equal(typeof output,'string');assert.ok(!/\b(?:workspace|catalog):/.test(output),name);
  next[section][name]=output;
  if(old[section][name]!==output)rows.push({section,name,source:old[section][name],published:spec,emits:output});
 }
}
for(const k of ['exports','engines','peerDependenciesMeta','bin','sideEffects','main','module','types']) assert.deepEqual(next[k],old[k],k);
assert.equal(next.dependencies.zod,'^4.6.7');
const bytes=JSON.stringify(next,null,2)+'\n';
fs.writeFileSync(manifest,bytes);
fs.writeFileSync(receipt,JSON.stringify({package:next.name,version:next.version,replacesPrivatePrototype:old.version,reason:'Published manifest protocol materialization with the official registry Core dependency pin.',officialManifestTarSha256:sha256(tar),publicLockSha256:sha256(lock),zod:{publishedRange:'^4.6.7',lockExact:zod.version,sri:originalLock.packages['zod@4.6.7'].resolution.integrity},manifestSha256:sha256(bytes),checkedSections:sections,changes:rows},null,2)+'\n');console.log({version:next.version,changes:rows.length,manifestSha256:sha256(bytes)});

