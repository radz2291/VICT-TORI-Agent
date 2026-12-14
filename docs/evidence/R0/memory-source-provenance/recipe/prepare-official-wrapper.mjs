import fs from 'node:fs';import path from 'node:path';import {createRequire} from 'node:module';
const q=process.cwd(), tool=path.resolve(process.env.R03_TOOLCHAIN_ROOT??'toolchain'), req=createRequire(import.meta.url), yaml=req('yaml');
const y=yaml.parse(fs.readFileSync('pnpm-lock.yaml','utf8')),lock=JSON.parse(fs.readFileSync('qualified-runtime-lock.json','utf8'));
function link(from,to){if(!fs.existsSync(from)||fs.existsSync(to))return;fs.mkdirSync(path.dirname(to),{recursive:true});fs.symlinkSync(from,to,'junction');}
function fromToolkit(to){for(const dep of ['tsdown','ts-morph','tsx','typescript','@microsoft/api-extractor','@types/node'])link(path.join(tool,'node_modules',dep),path.join(to,'node_modules',dep));link(path.resolve(process.env.R03_TYPES_BUILDER_DIR??path.join(tool,'official/node_modules/@internal/types-builder')),path.join(to,'node_modules/@internal/types-builder'));}
for(const v of [4,5,6,7]){
 const pkg='packages/_vendored/ai_v'+v, dir=path.resolve(q,pkg);fromToolkit(dir);
 for(const [n,dep] of Object.entries({...y.importers[pkg].dependencies,...y.importers[pkg].devDependencies})){
   const key=dep.version.startsWith('@')?dep.version:n+'@'+dep.version;
   if(lock.paths[key])link(lock.paths[key],path.join(dir,'node_modules',n));
 }
}
const m=path.resolve(q,'packages/memory');fromToolkit(m);
for(const [n,v] of Object.entries({'ai-sdk-v4':4,'ai-sdk-v5':5,'ai-v6':6,'ai-v7':7}))link(path.join(q,'packages/_vendored/ai_v'+v),path.join(m,'node_modules/@internal',n));
link(lock.paths['tokenx@1.6.0'],path.join(m,'node_modules/tokenx'));

