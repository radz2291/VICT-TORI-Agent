import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync,existsSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
// Historical archive-only diagnostic, not an active R0 qualification path.
assert.ok(existsSync(resolve(root,'vendor/stage01/mastra-core-1.88.0-alpha.10.tgz')),
  'Historical Stage01/02 archive-only diagnostic refused: the retired non-registry Core archive is absent. Do not restore or substitute it; use npm run verify:r0-packages for the active checkout.');
const pinName='@victframework/mastra';
const sourceCommit='1ec3127287d139f6d1448a6c89d1bb0790e6bd5d';
const sourceBaseline='74147c3cd4a771ea4b1c102ba6a82d97b1092d8b';
const read=(file)=>JSON.parse(readFileSync(resolve(root,file),'utf8'));
const write=(file,value)=>writeFileSync(resolve(root,file),JSON.stringify(value,null,2)+'\n');
const sha256=(file)=>'sha256:'+createHash('sha256').update(readFileSync(file)).digest('hex');
const integrity=(file)=>'sha512-'+createHash('sha512').update(readFileSync(file)).digest('base64');
const baseline=read('vendor/stage01/manifest.json').packages.find(p=>p.name===pinName);
const manifest=read('vendor/stage02/manifest.json');
const entry=manifest.packages.find(p=>p.name===pinName);
const original=resolve(root,baseline.archive);
assert.equal(integrity(original),baseline.integrity,'Use exact preserved Stage 1 bytes');
const archive=baseline.archive.replace('/stage01/','/stage02/');
const output=resolve(root,archive);
const patch=resolve(root,'vendor/stage02/mastra-adapter-dist.patch');
const source=resolve(root,'vendor/stage02/mastra-source/guarded-completion.ts');
const temp=mkdtempSync(join(tmpdir(),'vict-mastra-guarded-pack-'));
const members=['package/dist/adapter.js','package/dist/guarded-completion.js'];
try {
  execFileSync('tar',['-xzf',original,'-C',temp]);
  execFileSync('patch',['--batch','--forward','--fuzz=0','-p1','-i',patch],{cwd:temp});
  writeFileSync(join(temp,members[1]),stripTypeScriptTypes(readFileSync(source,'utf8')));
  execFileSync('tar',['--sort=name','--mtime=@0','--owner=0','--group=0','--numeric-owner','-czf',output,'package'],{cwd:temp});
  assert.deepEqual(execFileSync('tar',['-xOzf',original,'package/package.json']),
    execFileSync('tar',['-xOzf',output,'package/package.json']),'No dependency or export changes');
  const digest=integrity(output);
  assert.notEqual(digest,baseline.integrity);
  if(entry.archive!==baseline.archive)assert.equal(entry.integrity,digest,'Guarded archive regeneration must be byte-identical');
  Object.assign(entry,{archive,baseIntegrity:baseline.integrity,integrity:digest,sourceCommit,changes:members});
  const receipt=read('vendor/stage02/overlay-receipt.json');
  receipt.packages.mastra={archive:archive.split('/').at(-1),baseIntegrity:baseline.integrity,integrity:digest,
    sourceCommit,sourceBaseline,sourceDigest:sha256(source),distPatchDigest:sha256(patch),changes:members,removed:[]};
  const pkg=read('package.json'),lock=read('package-lock.json');
  pkg.dependencies[pinName]=lock.packages[''].dependencies[pinName]=lock.packages['node_modules/'+pinName].resolved='file:'+archive;
  lock.packages['node_modules/'+pinName].integrity=digest;
  write('package.json',pkg);
  write('package-lock.json',lock);
  write('vendor/stage02/manifest.json',manifest);
  write('vendor/stage02/overlay-receipt.json',receipt);
  console.log(JSON.stringify({archive,integrity:digest,sourceCommit}));
} finally {
  rmSync(temp,{recursive:true,force:true});
}
