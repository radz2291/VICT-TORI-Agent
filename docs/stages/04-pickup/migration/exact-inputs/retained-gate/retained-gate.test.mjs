import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {admitQualificationEvidence,requireIntegratedNativeAdapter} from './integrated-input-gate.mjs';

// Evidence-only post-handoff test. Not a migration or an authorization path.
test('the sealed exact target evidence conveys no migration or launch authority',()=>{
 const evidence=admitQualificationEvidence(fileURLToPath(new URL('./install-evidence',import.meta.url)));
 assert.equal(evidence.oldApp,'3834a9e4fcbbddf8735d827e45c17752a6b422a9');
 assert.equal(evidence.targetApp,'61768fcb49afe139b66965b5b2a5948a5ce38960');
 assert.equal(evidence.eligibility,'evidence-only-no-authority');
 assert.throws(requireIntegratedNativeAdapter,/PRODUCT_TYPED_OWNER_REVIEW_STOPPED_INSTALL_SCHEMA_NOT_AVAILABLE/);
});
