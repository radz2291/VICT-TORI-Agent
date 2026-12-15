import {OFFICIAL_CORE,EXACT_PILOT,PILOT_REGISTRY,verifyR0RegistryShape,verifyInstalledCore} from './mcp-pilot-registry-provenance.mjs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const manifestPath = process.argv[2] ?? 'vendor/stage01/manifest.json';
const lockPath = process.argv[3] ?? 'package-lock.json';
const readJson = path => JSON.parse(readFileSync(resolve(root,path),'utf8'));
const manifest = readJson(manifestPath);
const lock = readJson(lockPath);
const activeR0 = manifest.format === 3;
assert.equal(manifest.experimentalProfile,'tori-private-manifest-consumer@1');
assert.equal(createHash('sha256').update(readFileSync(resolve(root,lockPath))).digest('hex'),EXACT_PILOT.lockSha256);
assert.equal(createHash('sha256').update(readFileSync(resolve(root,'vendor/r0/framework-package-receipt.json'))).digest('hex'),EXACT_PILOT.framework.receiptSha256,'Unexpected hardened package receipt');
if (!activeR0) assert.ok(existsSync(resolve(root,'vendor/stage01/mastra-core-1.88.0-alpha.10.tgz')),
  'Historical Stage01/02 archive-only diagnostic refused: the retired non-registry Core archive is absent. Do not restore or substitute it; use npm run verify:r0-packages for the active checkout.');
const historical = process.argv.slice(4).includes('--historical-local-diagnostic');
if (activeR0) {
  assert.equal(resolve(root,manifestPath),resolve(root,'vendor/r0/manifest.json'));
  assert.equal(resolve(root,lockPath),resolve(root,'package-lock.json'));
  assert.ok(!historical,'Historical-only mode cannot select an active profile');
  verifyR0RegistryShape(manifest,lock,readJson('package.json'));
} else if (resolve(root,manifestPath)===resolve(root,'vendor/r0/manifest.json') || manifest.format===2 || manifest.registryPackages!==undefined || manifest.packages?.some(p=>p.archive?.startsWith('vendor/r0/'))) {
  assert.ok(historical&&manifest.format===2&&manifest.registryPackages===undefined,'Historical R0 format cannot be selected; use --historical-local-diagnostic for validation only');
}
assert.ok(process.argv.slice(4).every(x=>x==='--historical-local-diagnostic'),'Unknown pin verifier flag');
assert.ok(Array.isArray(manifest.packages) && manifest.packages.length, 'Manifest must name a nonempty package set');
const readPin = ({name, version, archive, integrity}) => {
  assert.match(name, /^(?:@[a-z0-9-]+\/)?[a-z0-9-]+$/);
  assert.match(archive, /^vendor\/[a-zA-Z0-9._/-]+\.tgz$/);
  assert.ok(!archive.split('/').some(part=>!part || part==='..' || part==='.'));
  const id = 'node_modules/'+name;
  const installedPin = lock.packages[id];
  assert.ok(installedPin, 'Missing consumer lock entry: '+name);
  assert.equal(installedPin.version,version,'Version mismatch: '+name);
  assert.equal(installedPin.resolved,'file:'+archive,'Archive path mismatch: '+name);
  assert.equal(installedPin.integrity,integrity,'Lock digest mismatch: '+name);
  assert.equal('sha512-'+createHash('sha512').update(readFileSync(resolve(root,archive))).digest('base64'),
    integrity,'Archive digest mismatch: '+name);
  assert.equal(createHash('sha256').update(readFileSync(resolve(root,archive))).digest('hex'),EXACT_PILOT.localSha256[archive]);
  return {name,version,archive,integrity};
};
const pins = manifest.packages.map(readPin).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
assert.equal(new Set(pins.map(p=>p.name)).size,pins.length,'Duplicate package name');
assert.equal(new Set(pins.map(p=>p.archive)).size,pins.length,'Duplicate archive path');
const archivePins = new Set(pins.map(p=>p.archive));
for (const entry of Object.values(lock.packages)) {
  if(entry.resolved?.startsWith('file:vendor/')) {
    assert.ok(archivePins.has(entry.resolved.slice('file:'.length)), 'Vendored lock entry absent in manifest: '+entry.resolved);
  }
}
// Launch-time validation takes no dependency on npm cache or network; bind the
// physical install to the independently derived official member fingerprint.
const physicalRegistryCore=activeR0?verifyInstalledCore(root,lock):undefined;
const packageSetDigest='sha256:'+createHash('sha256').update(JSON.stringify(
  activeR0 ? {format:3,packages:pins,registryPackages:PILOT_REGISTRY} : pins
)).digest('hex');
console.log(JSON.stringify(activeR0
  ? {packages:20,localArchives:17,registryPackages:3,registryCore:OFFICIAL_CORE,physicalRegistryCore,packageSetDigest}
  : {packages:pins.length,packageSetDigest}));
