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
const declarationUrl = new URL('../../../declaration/declarations/scene-review-ui.yaml', import.meta.url);

test('Scene Review declaration compiles against pinned stock catalog and typed fields', async () => {
  const source = parse(await readFile(declarationUrl, 'utf8'));
  const actionIds = ['tori.scene-review.start', 'tori.scene-review.answer', 'tori.scene-review.stop'];
  const result = compileUiDocument(source.documents[0], defaultSemanticElementCatalog(), b1CatalogDescriptors, {
    actionIds,
    viewFields: {
      runStatus: 'string', questionTitle: 'string', questionOptions: 'array',
      questionId: 'string', questionRevision: 'number', runId: 'string',
    },
    actionInputs: {
      'tori.scene-review.start': { requestId: 'string', sessionId: 'string', note: 'string' },
      'tori.scene-review.answer': { requestId: 'string', sessionId: 'string', questionId: 'string', questionRevision: 'number', optionId: 'string' },
      'tori.scene-review.stop': { requestId: 'string', sessionId: 'string', runId: 'string' },
    },
  });
  assert(result.ok, JSON.stringify(result));
  assert.deepEqual(result.plan.diagnostics, []);
  assert.equal(result.plan.documentId, 'tori.scene-review.run');
  assert.equal(result.plan.revision, '1');
  assert.deepEqual([...new Set(result.plan.extensions.map(row => row.extensionId + '@' + row.revision))].sort(), [
    'vict.catalog.button@1', 'vict.catalog.radio-group@1',
  ]);
});

test('replacement shell and Scene Review renderer compile without warnings', async () => {
  for (const filename of ['Workspace.svelte', 'SceneReview.svelte']) {
    const source = await readFile(new URL('../../../src/browser/' + filename, import.meta.url), 'utf8');
    assert.deepEqual(compile(source, { filename, generate: 'client', dev: true }).warnings, []);
  }
});
