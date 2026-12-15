// No package installation or build. Transpile exact patched module source into
// a disposable test overlay. The supplied dependency donor stays read-only.
import assert from 'node:assert/strict';
import {existsSync, mkdirSync,readFileSync,writeFileSync,symlinkSync} from 'node:fs';
import {resolve,join,basename} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
const [source,dependencyDonor,target]=process.argv.slice(2).map(p=>resolve(p));
const head=execFileSync('git',['-C',source,'rev-parse','HEAD'],{encoding:'utf8'}).trim();
assert.equal(head,'d50b737445154d596bd32263366839df4e14cbf8');
const dependency=join(dependencyDonor,'node_modules');
const {transformSync}=await import(pathToFileURL(join(dependency,'esbuild/lib/main.js')).href);
assert.equal(existsSync(target),false);
mkdirSync(target,{recursive:true});
symlinkSync(dependency,join(target,'node_modules'),'dir');
for (const relativePath of ['control/src/control-plane.ts','store-sqlite/src/agent-control-adapter.ts','store-sqlite/src/driver.ts',
  'store-sqlite/src/migrations.ts','store-sqlite/src/reviewed-decision-sqlite.ts']) {
  const src=readFileSync(join(source,'packages',relativePath),'utf8');
  const {code}=transformSync(src,{loader:'ts',target:'es2024',format:'esm',sourcefile:relativePath});
  writeFileSync(join(target,basename(relativePath,'.ts')+'.js'),code);
}
writeFileSync(join(target,'package.json'),'{"type":"module","private":true}');
