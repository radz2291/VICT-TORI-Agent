// Offline source/evidence admission only. No app launch, SQLite writes, journaling or profile inspection.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
const sha=x=>createHash('sha256').update(x).digest('hex');
const expected=Object.freeze({
 targetReport:'952fda91006118a07e1f247f231456ae2d56c0ccec46a0be47e7960d17c32e5b',
 buildReport:'add31b5494024a178d609bc48861acc02e7f56cbd4b29419cffb6a645b3bc06b',
 oldApp:'3834a9e4fcbbddf8735d827e45c17752a6b422a9',
 oldFramework:'d74957360bbae63a1b2586be11449060119b3003',
 targetApp:'61768fcb49afe139b66965b5b2a5948a5ce38960',
 targetFramework:'d50b737445154d596bd32263366839df4e14cbf8',
 qualifiedNativeManifest:'a251bc1b18d6219e2559c0328dd4b46246032d89c1a5f206173e6c586aaa896b',
 targetRelease:'v1_08fa465c05c444541e1e7cd480fb58840270d4d90f5343d7985ae644bd1c3fc0',
});
const fail=x=>{throw Error('TORI_INTEGRATED_MIGRATION_HOLD:'+x);};
export function admitQualificationEvidence(root) {
  const app=readFileSync(join(root,'app-build-receipt.json'));
  const manifest=readFileSync(join(root,'target-manifest.json'));
  if(sha(app)!==expected.buildReport||sha(manifest)!==expected.targetReport)return fail('QUALIFICATION_BYTES');
  const b=JSON.parse(app),m=JSON.parse(manifest);
  if (b.appCommit!==expected.targetApp||m.appCommit!==expected.targetApp||
    b.packageVerification.frameworkBuildCommit!==expected.targetFramework||m.appBuildReceiptSha256!==expected.buildReport||
    m.extension.id!=='tori.scene-review'||m.extension.version!=='1.0.2'||
    sha(JSON.stringify(m.nativeManifest))!==expected.qualifiedNativeManifest||m.target.releaseVersion!==expected.targetRelease||
    m.migrationBase.sourceKit.commit!==expected.oldFramework||m.migrationBase.expected.occurrence!==1||
    m.writeOrApproval!==false||m.selection!==false)return fail('UNEXPECTED_QUALIFICATION');
  return Object.freeze({oldApp:expected.oldApp,oldFramework:expected.oldFramework,targetApp:expected.targetApp,
    targetFramework:expected.targetFramework,manifest:expected.qualifiedNativeManifest,targetRelease:expected.targetRelease,
    expectedOldRelease:m.migrationBase.expected.release,expectedOldOccurrence:1,eligibility:'evidence-only-no-authority'});
}
export function admitLegacyHarnessSource(root) {
  const integrated=readFileSync(join(root,'m3-cold-profile.mjs'),'utf8');
  const authority=readFileSync(join(root,'m3-clone-native-operator.mts'),'utf8');
  if(sha(integrated)!=='afd14afa60183af332b47d0cbf198df4e86b5325fc006753c325e2ae28ea8c17'||
    sha(authority)!=='a3519b21a6d9d41d4bd21d490842de3077ac24ca27896a512b6b50009b5ffc1f'||
    !['stable-migration-copy','stable-cold-reopen','alphaBackout','native-conversation','previous'].every(x=>integrated.includes(x))||!authority.includes('f2033516a4d15e1ba1b4698031a422f4cb1a8093')||
    !authority.includes("version:'1.0.1'")||!authority.includes('op.decide(')||!authority.includes('op.commit('))
    return fail('LEGACY_AUDIT_INPUT_CHANGED');
  return Object.freeze({operation:'reuse-source-only-oracle',legacyAuthorityAllowed:false,qualifiedOldTarget:false,
    why:'The old harness binds f203/Scene Review 1.0.1 and uses stock native decide/commit with separately enrolled fictional actors.'});
}
export function requireIntegratedNativeAdapter() {
  // Absolutely no fallback to stock decide/commit or to the test-only source overlay.
  return fail('PRODUCT_TYPED_OWNER_REVIEW_STOPPED_INSTALL_SCHEMA_NOT_AVAILABLE');
}
