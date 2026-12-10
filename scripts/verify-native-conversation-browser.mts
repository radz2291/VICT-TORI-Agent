import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { build } from 'vite';

// Bundle the isolated entry with the installed browser renderer and stock
// implementations without replacing the normal app or starting any server.
const output = await build({
  configFile: false,
  plugins: [svelte()],
  build: {
    write: false,
    lib: {
      entry: fileURLToPath(new URL('../src/browser/NativeConversation.svelte', import.meta.url)),
      formats: ['es'],
    },
  },
});
assert.ok(Array.isArray(output) && output.some(bundle => 'output' in bundle &&
  bundle.output.some(asset => asset.type === 'chunk' && asset.isEntry)));
