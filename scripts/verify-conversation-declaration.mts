import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { addModule, checked } from '@victframework/scaffolder/composite';
import { parse } from 'yaml';
import { composerOptionsDescriptor } from '../src/host/composer-options-authoring.ts';
import { modelSelectorAuthoringDescriptor } from '../src/host/model-selector-authoring.ts';

const source = fileURLToPath(new URL('../declaration/', import.meta.url));

export async function verifyConversationDeclaration(metadataFile: string) {
  const { aiConversationAuthoringDescriptors } = await import(pathToFileURL(metadataFile).href);
  assert.ok(aiConversationAuthoringDescriptors.some(
    ({ id, revision }: { id: string; revision: string }) => id === 'vict.ai.prompt-input' && revision === '3',
  ));

  const candidateRoot = mkdtempSync(join(tmpdir(), 'tori-conversation-compile-'));
  const scratch = join(candidateRoot, 'declaration');
  const modulePath = 'declarations/conversation.yaml';
  // Compile against the real fixture composition without mutating or activating it.
  try {
    cpSync(source, scratch, { recursive: true });
    rmSync(join(scratch, modulePath));
    const fragment = parse(readFileSync(join(source, modulePath), 'utf8'));
    const native = {
      uiExtensions: [...aiConversationAuthoringDescriptors, modelSelectorAuthoringDescriptor, composerOptionsDescriptor],
      // Compiler catalog only: there are deliberately no capability implementations or authority grants.
      contracts: [
        { id: 'tori.conversation.send-input', revision: '1', presentationFields: { text: 'string' } },
        { id: 'tori.conversation.stop-input', revision: '1', presentationFields: {} },
        { id: 'tori.conversation.action-receipt', revision: '1', presentationFields: { accepted: 'boolean' } },
      ],
      capabilities: [
        { id: 'tori.conversation.send-turn', revision: '1' },
        { id: 'tori.conversation.stop-turn', revision: '1' },
      ],
    };
    const authored = addModule(scratch, { file: modulePath, fragment }, native);
    assert.equal(authored.created, modulePath);
    const build = checked(scratch, native);
    const plan = build.plan.documentPlans?.['tori.conversation@1'];
    assert.ok(plan);
    assert.equal(plan.documentId, 'tori.conversation');
    assert.equal(plan.revision, '1');
    assert.ok(plan.sourceDigest);
    assert.deepEqual(plan.extensions.map(({ extensionId, revision }) => extensionId + '@' + revision).sort(),
      ['tori.composer-options@1', 'vict.ai.model-selector@1', 'vict.ai.prompt-input@3', 'vict.ai.transcript@1']);
    assert.deepEqual(Object.keys(fragment.documents[0].localState).sort(),
      ['agentData', 'agentEnabled', 'agentSelection', 'composerPlaceholder', 'message', 'modelEnabled', 'modelOptions', 'modelSelection', 'modelVisible', 'running', 'sendEnabled', 'stopEnabled', 'transcriptData']);

    assert.equal(build.candidate.assembly.agents.length, 2);
    assert.ok(build.sourceEvidence.entries.some(({ key, span }) => key === 'document:tori.conversation@1' && span.file === modulePath));
    const generated = readFileSync(join(scratch, modulePath), 'utf8');
    assert.equal(build.sourceEvidence.files.find(({ file }) => file === modulePath)?.sha256,
      createHash('sha256').update(generated).digest('hex'));
    assert.throws(() => checked(scratch, { ...native, uiExtensions: [] }), /VICT compiler refused|VICT UI diagnostics/);
    assert.throws(() => checked(scratch, { ...native, capabilities: native.capabilities.slice(0, 1) }), /exact native registry entry/);
    const wrongType = generated.replace(
      /text:\s*\n\s*type: ref\s*\n\s*path: \$output/,
      'text:\n                  type: literal\n                  value: false',
    );
    assert.notEqual(generated, wrongType, 'typed Send test must alter the emitted document');
    assert.throws(() => checked(scratch, native, new Map([[modulePath, wrongType]])), /VICT compiler refused|VICT UI diagnostics/);
    return { validation: authored.validation, applicationVersion: build.plan.applicationVersion };
  } finally {
    // This scratch directory was uniquely allocated by this proof.
    rmSync(candidateRoot, { recursive: true, force: true });
  }
}

if (process.argv[2]) console.log(await verifyConversationDeclaration(process.argv[2]));
