import assert from 'node:assert/strict';
import {mkdtempSync,readdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {stringify} from 'yaml';
import {compileExtensionComposition} from '../../src/host/extension-composition.ts';

const base=stringify({format:'vict-composite@1',app:{id:'tori.extension-proof',name:'Extension proof',revision:'1',composition:{}},
  modules:['home.yaml']});
const home=stringify({id:'home',routes:[{id:'proof.home',path:'/',screenId:'proof.home-screen'}],
  screens:[{id:'proof.home-screen',title:'Home',layout:[{name:'main',surfaces:[{role:'text',id:'proof.home.text',content:'Base'}]}]}]});
const bytes='# exact verified package bytes\n'+stringify({
  id:'daily-brief',routes:[{id:'proof.daily-brief',path:'/brief',screenId:'proof.brief-screen'}],
  screens:[{id:'proof.brief-screen',title:'Brief',layout:[{name:'main',surfaces:[{role:'text',id:'proof.brief.text',content:'First package'}]}]}]});
const module={extensionId:'tori.daily-brief',path:'module.yaml',source:bytes};
function setup(t:{after(cb:()=>void):void}){
  const root=mkdtempSync(join(tmpdir(),'tori-extension-test-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  writeFileSync(join(root,'app.yaml'),base);
  writeFileSync(join(root,'home.yaml'),home);
  return root;
}

test('Foundry compiles original and installed module bytes into one isolated candidate',t=>{
  const baseRoot=setup(t);
  const built=compileExtensionComposition({baseRoot,modules:[module],catalog:{}});
  const origin=built.moduleOrigins[0]!;
  assert.equal(built.readSource(origin.file),bytes);
  assert.equal(built.readSource('home.yaml'),home);
  assert.deepEqual(built.built.candidate.declaration.routes.map(r=>r.id),['proof.home','proof.daily-brief']);
  assert.ok(built.built.sourceEvidence.entries.some(x=>x.key==='route:proof.daily-brief' && x.span.file===origin.file));
  assert.deepEqual(readdirSync(baseRoot).sort(),['app.yaml','home.yaml']);
  assert.equal(readFileSync(join(baseRoot,'app.yaml'),'utf8'),base);
  const again=compileExtensionComposition({baseRoot,modules:[module],catalog:{}});
  assert.equal(again.built.plan.applicationVersion,built.built.plan.applicationVersion);
});
test('path traversal, collisions and unrecognized YAML do not touch the base',t=>{
  const baseRoot=setup(t), catalog={};
  for(const path of ['../../escape.yaml','/escape.yaml','\\escape.yaml','dir/../escape.yaml']){
    assert.throws(()=>compileExtensionComposition({baseRoot,catalog,modules:[{...module,path}]}),/TORI_DECLARATION_PATH/);
  }
  assert.throws(()=>compileExtensionComposition({baseRoot,catalog,modules:[module,module]}),/TORI_EXTENSION_MODULE_DUPLICATE/);
  assert.throws(()=>compileExtensionComposition({baseRoot,catalog,modules:[{...module,source:'id: first\nid: second'}]}));
  assert.equal(readFileSync(join(baseRoot,'app.yaml'),'utf8'),base);
});
