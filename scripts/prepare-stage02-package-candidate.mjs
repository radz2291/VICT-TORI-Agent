import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {copyFileSync,mkdirSync,existsSync,readFileSync,realpathSync,writeFileSync} from 'node:fs';
import {basename,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
// Historical archive-only diagnostic, not an active R0 qualification path.
assert.ok(existsSync(resolve(root,'vendor/stage01/mastra-core-1.88.0-alpha.10.tgz')),
  'Historical Stage01/02 archive-only diagnostic refused: the retired non-registry Core archive is absent. Do not restore or substitute it; use npm run verify:r0-packages for the active checkout.');
const [overlayArg]=process.argv.slice(2);
assert.ok(overlayArg,'Usage: node scripts/prepare-stage02-package-candidate.mjs <built VICT overlay directory>');
const overlay=realpathSync(overlayArg), target=realpathSync(root);
const git=(cwd,params)=>execFileSync('git',params,{cwd,encoding:'utf8'}).trim();
assert.equal(git(target,['status','--porcelain']),'','Use a fresh target checkout');
const receipt=JSON.parse(readFileSync(join(overlay,'overlay-receipt.json'),'utf8'));
const upstreamSha=receipt.sourceCommit;
assert.match(upstreamSha,/^[0-9a-f]{40}$/);
const manifest=JSON.parse(readFileSync(resolve(root,'vendor/stage01/manifest.json'),'utf8'));
const pkg=JSON.parse(readFileSync(resolve(root,'package.json'),'utf8'));
const lock=JSON.parse(readFileSync(resolve(root,'package-lock.json'),'utf8'));
const identities=['@victframework/sdk','@victframework/application','@victframework/scaffolder'];
const metadata=path=>JSON.parse(execFileSync('tar',['-xOzf',path,'package/package.json'],{encoding:'utf8'}));
const integrity=path=>'sha512-'+createHash('sha512').update(readFileSync(path)).digest('base64');
const relevant=m=>Object.fromEntries(['name','version','dependencies','optionalDependencies','peerDependencies',
  'peerDependenciesMeta','engines','os','cpu','bin'].map(k=>[k,m[k]]));
const pins=[];
for(const name of identities){
    const old=manifest.packages.find(pin=>pin.name===name);
    assert.ok(old);
    assert.equal(integrity(resolve(root,old.archive)),old.integrity);
    const next=receipt.packages[name.slice('@victframework/'.length)];
    assert.ok(next&&basename(next.archive)===next.archive);
    assert.equal(next.baseIntegrity,old.integrity);
    const path=join(overlay,next.archive);
    assert.equal(integrity(path),next.integrity);
    assert.deepEqual(relevant(metadata(path)),relevant(metadata(resolve(root,old.archive))),
      'Dependency metadata changed; qualify a deliberately regenerated lock instead: '+name);
    const archive='vendor/stage02/'+basename(path);
    const oldLock=lock.packages['node_modules/'+name];
    assert.equal(oldLock.integrity,old.integrity);
    assert.equal(oldLock.resolved,'file:'+old.archive);
    assert.equal(pkg.dependencies[name],oldLock.resolved);
    assert.equal(lock.packages[''].dependencies[name],oldLock.resolved);
    const digest=integrity(path);
    assert.notEqual(digest,old.integrity,'Candidate package unexpectedly unchanged: '+name);
    pins.push({name,archive,path,digest,changes:next.changes});
  }

  // Preserve immutable Stage 01 archives and manifest; only amend the selected
  // package dependencies in this separate candidate checkout.
  mkdirSync(resolve(root,'vendor/stage02'));
  for(const {name,archive,path,digest,changes} of pins){
    copyFileSync(path,resolve(root,archive),1);
    const old=manifest.packages.find(pin=>pin.name===name);
    const pin=lock.packages['node_modules/'+name];
    pin.integrity=digest;
    pkg.dependencies[name]=lock.packages[''].dependencies[name]=pin.resolved='file:'+archive;
    Object.assign(old,{archive,baseIntegrity:old.integrity,integrity:digest,sourceCommit:upstreamSha,changes});
  }
  const write=(name,value)=>writeFileSync(resolve(root,name),JSON.stringify(value,null,2)+'\n','utf8');
  write('vendor/stage02/manifest.json',{...manifest,scope:'Stage 02 candidate; clean install and native qualification required'});
  write('vendor/stage02/overlay-receipt.json',receipt);
  for(const name of ['application-index-dist.patch','application-native-binding-dist.patch']){
    copyFileSync(join(overlay,name),resolve(root,'vendor/stage02',name),1);
  }
  write('package.json',pkg);
  write('package-lock.json',lock);
  console.log('Prepared candidate package pins. Run npm ci and native acceptance in this checkout; nothing was selected.');
