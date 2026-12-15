import assert from 'node:assert/strict';
import {cp,mkdir,mkdtemp,readFile,realpath,rm,writeFile} from 'node:fs/promises';
import {join,resolve,sep} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {computeReleaseVersion} from '@victframework/application';
import {standardWorkspaceExtensions} from '../../extensions/workspace-registry.ts';
import {loadExtensionPackage,resolveExtensionCandidate} from '../../src/extensions/index.ts';
import {compileSceneReviewMigrationAuthoring} from '../../src/host/native-fixture.ts';
import {compileReviewedSceneWorkflowIdentities,reviewedSceneMigrationAuthoring} from '../fixtures/scene-migration-authoring.ts';

const [kernelPath,applicationPath,baselineEvidence,baselineSha,ordinaryComparisonPath]=process.argv.slice(2);
assert(kernelPath&&applicationPath&&baselineEvidence&&baselineSha);
const {compileGraph}=await import(pathToFileURL(await realpath(kernelPath)).href);
const {projectNativeComposedManifest}=await import(pathToFileURL(await realpath(applicationPath)).href);
const raw=await readFile(baselineEvidence);
assert.equal(createHash('sha256').update(raw).digest('hex'),baselineSha,'require reviewed baseline receipt bytes');
const prior=JSON.parse(raw);
assert.equal(prior.preflight.sourceKit.commit,'d74957360bbae63a1b2586be11449060119b3003');
assert.equal(prior.preflight.old.occurrence,1);
const ordinary=ordinaryComparisonPath?JSON.parse(await readFile(ordinaryComparisonPath,'utf8')):undefined;
const target=ordinary??{
  kit:prior.preflight.targetKit, lockDigest:prior.preflight.lockComparison.target,
  expected:prior.preflight.observedPreparedTarget.nativeRelease, fullManifest:undefined,
};
assert(target.expected&&target.kit&&target.lockDigest);
const [registered]=standardWorkspaceExtensions([]);
const original=loadExtensionPackage(registered.directory);
assert.equal(original.manifest.id,'tori.scene-review');
assert.equal(original.manifest.requires.vict,target.kit.version);
const old=prior.preflight.old;
const expected={release:old.nativeRelease.releaseVersion,occurrence:old.occurrence};
const compatibility={extensionApi:'1.0.0',vict:target.kit.version,renderer:target.kit.version,packageSetDigest:target.kit.digest};
const registry={
  grants:original.manifest.grants,
  contributions:original.manifest.contributions.map(({module,whenDependency,...row})=>({...row,
    extensionId:original.manifest.id,implementationDigest:registered.implementationDigest})),
};
const oldVersion=prior.preflight.lockComparison.sourcePackageDigest;
const ledger=[{id:original.manifest.id,version:'1.0.0',digest:oldVersion}];
assert.throws(()=>resolveExtensionCandidate({packages:[{snapshot:original}],compatibility,registry,expected,knownVersions:ledger}),
  {code:'EXTENSION_VERSION_CONFLICT'});
// Compare exact ordinary target 1.0.0 identity without treating it as an authorized migration.
const comparison=resolveExtensionCandidate({packages:[{snapshot:original}],compatibility,registry,expected});
assert.equal(comparison.lockDigest,target.lockDigest);
const root=await mkdtemp(join(await realpath(tmpdir()),'tori-scene-review-compile-only-'));
try{
  const draft=join(root,'versioned-package');await mkdir(draft,{mode:0o700});
  const rawManifest=await readFile(join(registered.directory,'extension.yaml'),'utf8');
  assert.equal((rawManifest.match(/^version: 1[.]0[.]0$/gm)??[]).length,1);
  await writeFile(join(draft,'extension.yaml'),rawManifest.replace(/^version: 1[.]0[.]0$/m,'version: 1.0.1'),{flag:'wx'});
  for(const module of original.modules){
    const source=resolve(registered.directory,module.path),dest=resolve(draft,module.path);
    assert(source.startsWith(resolve(registered.directory)+sep)&&dest.startsWith(draft+sep));
    assert.equal(await realpath(source),source);
    await mkdir(resolve(dest,'..'),{recursive:true});await cp(source,dest,{errorOnExist:true,force:false});
  }
  const next=loadExtensionPackage(draft);
  const {version:show1,...p1}=original.manifest;
  const {version:show2,...p2}=next.manifest;
  assert.equal(show1,'1.0.0');assert.equal(show2,'1.0.1');assert.deepEqual(p1,p2);
  const proposal=resolveExtensionCandidate({packages:[{snapshot:next}],compatibility,registry,expected,knownVersions:ledger});
  async function compile(set:typeof proposal){
    const authoring=await reviewedSceneMigrationAuthoring(set);
    const {build,releaseManifest,agentActivations}=await compileSceneReviewMigrationAuthoring(root,authoring);
    const {assembly,releaseManifest:manifest}=projectNativeComposedManifest({
      plan:build.plan,releaseManifest,agentActivations,declaredAgentProfiles:build.candidate.assembly.agents.map(({id,revision})=>({id,revision})),
      workflowIdentities:compileReviewedSceneWorkflowIdentities(build,set,compileGraph),
      workflowAgents:build.candidate.assembly.workflows.flatMap(({actionId,agent})=>agent?[{actionId,agent}]:[]),
      schedules:build.candidate.assembly.triggers,contractRefs:build.candidate.assembly.contractRefs,
      capabilityRefs:build.candidate.assembly.capabilityRefs,contributionSetDigest:set.lockDigest,
    });
    return {applicationVersion:manifest.applicationVersion,activationBinding:assembly.assemblyVersion,
      releaseVersion:computeReleaseVersion(manifest),workflowCount:assembly.workflows.length,manifest};
  }
  const comparisonManifest=await compile(comparison);
  const equalHashKeys=['applicationVersion','activationBinding','releaseVersion'] as const;
  for(const field of equalHashKeys)
    assert.equal(comparisonManifest[field],target.expected[field],field);
  if(target.fullManifest!==undefined)
    assert.equal(JSON.stringify(comparisonManifest.manifest),target.fullManifest,'ordinary native manifest byte equality');
  const prepared=await compile(proposal);
  assert.equal(prepared.applicationVersion,comparisonManifest.applicationVersion);
  assert.notEqual(prepared.releaseVersion,comparisonManifest.releaseVersion);
  assert.deepEqual(proposal.expected,{release:expected.release,occurrence:String(expected.occurrence)});
  assert.equal(prepared.workflowCount,6);
  console.log(JSON.stringify({
    result:'PASS_SOURCE_BOUND_OFFLINE_MANIFEST_IDENTITY',exactKit:target.kit,comparedOrdinaryManifestBytes:target.fullManifest!==undefined,
    comparedOrdinaryCanonicalIdentity:true,comparison:comparisonManifest,proposal:{...prepared,contributionLock:proposal.lockDigest,
      candidateDigest:proposal.candidateDigest,base:proposal.expected},nativeChangeSetWritten:false,approvalWritten:false,selected:false,
  },null,2));
}finally{await rm(root,{recursive:true,force:true});}
