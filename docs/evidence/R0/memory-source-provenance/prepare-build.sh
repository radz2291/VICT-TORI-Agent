#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "$0")" && pwd)
export R03_TOOLCHAIN_ROOT="${R03_TOOLCHAIN_ROOT:?set the scoped toolchain root}"
export R03_TYPES_BUILDER_DIR="$root/types-builder"
peers="${R03_OFFICIAL_PEERS:?set verified peers node_modules path}"
t="$R03_TOOLCHAIN_ROOT/node_modules"
vitest="${R03_VITEST_PACKAGE:?set the verified Vitest package path}"
cd "$root/src"
node "$root/recipe/prepare-official-wrapper.mjs"
m=packages/memory/node_modules
mkdir -p "$m/@mastra"
for n in core schema-compat; do test -e "$m/@mastra/$n" || ln -s "$peers/@mastra/$n" "$m/@mastra/$n"; done
test -e "$m/vitest" || ln -s "$vitest" "$m/vitest"
node --input-type=module <<'JS'
import fs from 'node:fs';import path from 'node:path';import {createRequire} from 'node:module';
const req=createRequire(path.resolve('pnpm-lock.yaml'));
const publicLock=req('yaml').parse(fs.readFileSync('pnpm-lock.yaml','utf8'));
const lock=JSON.parse(fs.readFileSync('qualified-runtime-lock.json','utf8'));
for(const [n,v] of [['zod','4.6.7'],['@types/json-schema','7.0.15'],['@opentelemetry/api','1.10.0'],['@types/chai','5.2.3'],['chai','6.3.0'],...Object.entries(publicLock.importers['packages/memory'].dependencies).filter(([,dep])=>!dep.version.startsWith('link:')).map(([name,dep])=>[name,dep.version])]){
 const dst=path.resolve('packages/memory/node_modules',n),src=lock.paths[n+'@'+v];if(!src)throw Error(n);fs.mkdirSync(path.dirname(dst),{recursive:true});if(!fs.existsSync(dst))fs.symlinkSync(src,dst,'dir');
}
JS
for v in 4 5 6 7; do
 (cd "packages/_vendored/ai_v$v"; node "$t/tsdown/dist/run.mjs" --config tsdown.config.ts; if [ "$v" = 4 ]; then
 node "$t/tsdown/dist/run.mjs" --config tsdown.test.config.ts
 node --import "$t/tsx/dist/loader.mjs" scripts/finalize-build.ts
 fi) 2>&1 | tee "$root/build-wrapper-$v.log"
done
(cd packages/memory; node "$t/tsdown/dist/run.mjs" --config tsdown.config.ts) 2>&1 | tee "$root/build-memory.log"
