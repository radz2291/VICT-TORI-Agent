import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const manifestPath = process.argv[2] ?? 'vendor/stage01/manifest.json';
const lockPath = process.argv[3] ?? 'package-lock.json';
const readJson = path => JSON.parse(readFileSync(resolve(root,path),'utf8'));
const manifest = readJson(manifestPath);
const lock = readJson(lockPath);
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
const packageSetDigest = 'sha256:'+createHash('sha256').update(JSON.stringify(pins)).digest('hex');
console.log(JSON.stringify({packages:pins.length,packageSetDigest}));
