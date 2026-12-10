import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { compile } from 'svelte/compiler';
import { compileUiDocument, defaultSemanticElementCatalog } from '@victframework/ui';
import { parse } from 'yaml';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

// Load stock descriptors from the installed, pinned archive without loading
// its Svelte leaves or asking Node to strip TypeScript inside node_modules.
const entry = import.meta.resolve('@victframework/ui-svelte');
const descriptors = await build({
  entryPoints: [fileURLToPath(new URL('./catalog/components/descriptors.ts', entry))],
  write: false, bundle: true, format: 'esm',
});
const { b1CatalogDescriptors } = await import(
  'data:text/javascript;base64,' + Buffer.from(descriptors.outputFiles[0].contents).toString('base64')
);
const bindings = [
  {
    file: 'scene-review-card.yaml', documentId: 'tori.scene-review.card', revision: '1',
    controls: ['vict.catalog.button@1', 'vict.catalog.radio-group@1'],
    actionInputs: { 'tori.scene-review.card.answer': { optionId: 'string' } },
  },
  {
    file: 'scene-review-ui.yaml', documentId: 'tori.scene-review.run', revision: '2',
    controls: ['vict.catalog.button@1', 'vict.catalog.radio-group@1'],
    actionInputs: {
      'tori.scene-review.start': { requestId: 'string', sessionId: 'string', note: 'string' },
      'tori.scene-review.answer': { requestId: 'string', sessionId: 'string', questionId: 'string', questionRevision: 'number', optionId: 'string' },
      'tori.scene-review.draft.start': { requestId: 'string', sessionId: 'string', originRunId: 'string' },
      'tori.scene-review.draft.stop': { requestId: 'string', sessionId: 'string', originRunId: 'string', turnId: 'string' },
    },
  },
  {
    file: 'scene-review-brief-ui.yaml', documentId: 'tori.scene-review.brief', revision: '1',
    controls: ['vict.catalog.radio-group@1', 'vict.catalog.switch@1'],
    actionInputs: {
      'tori.scene-review.artifact.save': { requestId: 'string', sessionId: 'string', artifactId: 'string', baseRevision: 'number', content: 'string' },
      'tori.scene-review.artifact.observe': { requestId: 'string', sessionId: 'string', artifactId: 'string', enabled: 'boolean' },
    },
  },
];

for (const binding of bindings) {
  test(binding.documentId + ' compiles against pinned stock catalog and typed fields', async () => {
    const source = parse(await readFile(new URL('../../../extensions/scene-review/declaration/' + binding.file, import.meta.url), 'utf8'));
    const result = compileUiDocument(source.documents[0], defaultSemanticElementCatalog(), b1CatalogDescriptors, {
      actionIds: Object.keys(binding.actionInputs),
      viewFields: source.viewFields,
      actionInputs: binding.actionInputs,
    });
    assert(result.ok, JSON.stringify(result));
    assert.deepEqual(result.plan.diagnostics, []);
    assert.equal(result.plan.documentId, binding.documentId);
    assert.equal(result.plan.revision, binding.revision);
    assert.deepEqual([...new Set(result.plan.extensions.map(row => row.extensionId + '@' + row.revision))].sort(), binding.controls);
  });
}

test('replacement shell, adapters and panels compile without warnings', async () => {
  for (const filename of ['src/browser/Workspace.svelte', 'src/browser/ExtensionWorkspace.svelte',
    'src/browser/GenericExtensionDocument.svelte', 'src/browser/ChatExtensionCard.svelte',
    'extensions/scene-review/browser/SceneReview.svelte', 'extensions/scene-review/browser/SceneReviewConnection.svelte',
    'extensions/scene-review/browser/SceneBriefPanel.svelte']) {
    const source = await readFile(new URL('../../../' + filename, import.meta.url), 'utf8');
    assert.deepEqual(compile(source, { filename, generate: 'client', dev: true }).warnings, []);
  }
});
