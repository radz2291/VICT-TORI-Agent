import {test} from 'node:test';
import assert from 'node:assert/strict';
import {admitQualificationEvidence,admitLegacyHarnessSource,requireIntegratedNativeAdapter} from './integrated-input-gate.mjs';
test('admit exact private proof inputs and distinguish old reusable launch oracle from forbidden legacy authority',()=>{
 const evidence=admitQualificationEvidence(process.env.TORI_D50_TARGET_EVIDENCE??'evidence-target/install-evidence');
 const audit=admitLegacyHarnessSource(process.env.TORI_M3_SOURCE_EVIDENCE??'evidence-legacy');
 assert.equal(evidence.oldApp.slice(0,7),'3834a9e');
 assert.equal(evidence.targetApp.slice(0,7),'61768fc');
 assert.equal(evidence.eligibility,'evidence-only-no-authority');
 assert.equal(audit.legacyAuthorityAllowed,false);
 assert.throws(()=>requireIntegratedNativeAdapter(),/PRODUCT_TYPED_OWNER_REVIEW_STOPPED_INSTALL_SCHEMA_NOT_AVAILABLE/);
});
