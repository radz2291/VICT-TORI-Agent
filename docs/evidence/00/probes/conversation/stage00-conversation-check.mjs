import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

const disableDiscovery = { noDiscovery: true, include: [] };
const expectsAttachment = process.argv.includes('--with-attachment');
const server = await createServer({
  configFile: false,
  plugins: [svelte()],
  optimizeDeps: disableDiscovery,
  server: { middlewareMode: true, hmr: false, watch: null },
  ssr: {
    optimizeDeps: disableDiscovery,
    noExternal: [/^@victframework\//, 'bits-ui', 'runed'],
  },
});
try {
  const { render } = await server.ssrLoadModule('svelte/server');
  const { default: fixture } = await server.ssrLoadModule('/stage00-conversation-probe.svelte');
  const { body } = render(fixture);
  assert.match(body, /STAGE00_VISIBLE_CHAT/);
  assert.equal(body.includes('STAGE00_ATTACHED_CARD'), expectsAttachment);
  console.log(`Public reply rendered. Supplied turn attachment ${expectsAttachment ? 'rendered' : 'absent'}.`);
} finally {
  await server.close();
}
