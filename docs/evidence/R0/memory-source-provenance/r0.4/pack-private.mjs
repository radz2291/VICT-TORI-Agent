import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url))), src=path.join(root,'src'), d=path.join(src,'packages/memory');
const pack=JSON.parse(fs.readFileSync(path.join(d,'package.json'),'utf8'));
assert.equal(pack.private,true);
assert.equal(pack.version,'1.43.0-alpha.7.r0.4');
assert.equal(pack.dependencies['@types/json-schema'],'7.0.15');
assert.equal(pack.peerDependencies['@mastra/core'],'1.88.0-alpha.10');
assert.ok(fs.existsSync(path.join(d,'dist/index.d.ts')));
assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(root,'recipe/memory-only.patch'))).digest('hex'),'b9830b44f55b3d22dd43ba962475b37a84e76f9e7139a9f66ef7fece781a1dd3');
const tests=path.join(root,'manifest-receipt.json'), lock=JSON.parse(fs.readFileSync(path.join(src,'qualified-runtime-lock.json'),'utf8'));
const notice=path.join(d,'THIRD-PARTY-NOTICES');fs.mkdirSync(notice,{recursive:true});
const inventory={};
for(const dir of Object.values(lock.paths)){
 const m=JSON.parse(fs.readFileSync(path.join(dir,'package.json'),'utf8')),id=m.name+'@'+m.version;
 if(inventory[id])continue;
 const files=fs.readdirSync(dir,{withFileTypes:true}).filter(x=>x.isFile()&&/^(licen[cs]e|notice|copying)(\.|$)/i.test(x.name)).map(x=>x.name).sort();
 inventory[id]={license:m.license??null,files};
 for(const f of files)fs.copyFileSync(path.join(dir,f),path.join(notice,id.replaceAll('/','__')+'__'+f));
}
const write=(loc,value)=>fs.writeFileSync(loc,JSON.stringify(value,null,2)+'\n');
write(path.join(notice,'INDEX.json'),inventory);
const license=fs.readFileSync(process.env.VICT_CANONICAL_APACHE_LICENSE);
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
assert.equal(sha(license),'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30');
fs.writeFileSync(path.join(d,'LICENSE'),license);
fs.copyFileSync(path.join(src,'LICENSE.md'),path.join(d,'LICENSE.md'));
fs.writeFileSync(path.join(d,'NOTICE.md'),'# Private R0 Memory qualification only\n\nMastra upstream b9b60659af4e5cef82aeef23595d02e299299b2d. Original notices in LICENSE.md. Package source adds guarded root handling, deterministic exclusive branch creation and replay, prefix mutation policy, and a direct official Core peer. See R0-PROVENANCE.json. Third-party dependency inventory is retained for review; absent file entries are unresolved, not a distribution approval. No public publish or upload.\n');
write(path.join(d,'R0-PROVENANCE.json'),{
 status:'Private qualification candidate, not approved for external distribution.',
 source:'b9b60659af4e5cef82aeef23595d02e299299b2d',
 appliesPatch:'memory-recovered-source.patch only included packages/memory/**; Core is not patched or repacked',
 // Recorded field from the approved historical artifact. Its old multi-scope patch is not needed to build this source projection.
 patchSHA256:'db2b83e5c8589f8b81cb9bf4861ca1d8f2388467c22798caecefc173474e3b42',
 manifestReceiptSHA256:sha(fs.readFileSync(tests)),
 typeDependencyReceiptSHA256:sha(fs.readFileSync(path.join(root,'r0.4/type-dependency-receipt.json'))),
 officialCore:{version:'1.88.0-alpha.10',sri:'sha512-HKPV/Aa/lMP74o8F0xRYpfilF/CtPibtYPJXy5lXlA7pE8hiD9CU/XeJs7WTKvtKgYyTWOLir7XlRAf2/FpXXA=='},
 build:'Node 24.24.0, upstream tsdown config, tsdown 0.23.1 and rolldown 1.2.19'
});
pack.files=[...new Set([...pack.files,'NOTICE.md','LICENSE.md','THIRD-PARTY-NOTICES','R0-PROVENANCE.json'])];
write(path.join(d,'package.json'),pack);
