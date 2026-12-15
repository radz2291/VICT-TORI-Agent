<script lang="ts">
  import { Button } from '@victframework/ui-svelte/catalog/button';
  import type { McpFixtureView, McpReviewCommand } from '../host/mcp-fixture-catalog';
  let { catalog, disabled, command }: {catalog:McpFixtureView;disabled:boolean;command:(intent:McpReviewCommand)=>Promise<void>} = $props();
  const labels = { unavailable: 'Unavailable', unreviewed: 'Needs review', approved: 'Approved', disconnected: 'Disconnected' } as const;
</script>

<section aria-labelledby="mcp-catalog-heading">
  <h3 id="mcp-catalog-heading">Fictional MCP connection catalog</h3>
  <p>Development fixtures only. Approving a connection does not launch it, test it, or give an agent access.</p>
  {#each catalog.entries as entry (entry.descriptor.namespace)}
    {@const spec = entry.descriptor}
    <article aria-label={spec.title}>
      <h4>{spec.title}</h4>
      <p>{labels[entry.state]} · Revision {entry.revision}</p>
      {#if entry.pending}
        {@const pending = entry.pending}
        <dl>
          <dt>Connection namespace</dt><dd><code>{spec.namespace}</code></dd>
          <dt>Endpoint identity</dt><dd>{spec.endpointIdentity}</dd>
          <dt>Credential revision</dt><dd>{spec.credentialRevision} (no credentials)</dd>
          <dt>Negotiated protocol required</dt><dd>{spec.protocol}</dd>
          <dt>Reviewed diagnostic</dt><dd><code>{spec.tool.id}</code> · {spec.tool.effect}</dd>
          <dt>Descriptor fingerprint</dt><dd><code>{entry.fingerprint}</code></dd>
        </dl>
        <details><summary>Reviewed input and result schemas</summary>
          <pre>{JSON.stringify({input:spec.tool.inputSchema,result:spec.tool.outputSchema},null,2)}</pre>
        </details>
        <Button.Root type="button" {disabled} onclick={() => void command({kind:'approve',connectionId:spec.namespace,candidateId:pending.id})}>
          Approve {spec.title}
        </Button.Root>
      {:else if entry.state === 'approved'}
        {#if entry.receipt}<p role="status">Last successful test · MCP {entry.receipt.protocol} · Revision {entry.receipt.revision}</p>{/if}
        <Button.Root type="button" variant="outline" {disabled}
          onclick={() => void command({kind:'test',connectionId:spec.namespace,expectedRevision:entry.revision})}>Test {spec.title}</Button.Root>
        <Button.Root type="button" variant="outline" {disabled}
          onclick={() => void command({kind:'disconnect',connectionId:spec.namespace,expectedRevision:entry.revision})}>Disconnect {spec.title}</Button.Root>
      {:else}
        <Button.Root type="button" variant="outline" {disabled}
          onclick={() => void command({kind:'prepare',connectionId:spec.namespace,expectedRevision:entry.revision})}>Review {spec.title}</Button.Root>
      {/if}
    </article>
  {/each}
</section>

<style>
  section,article{display:grid;gap:.6rem;min-width:0}
  article{border:1px solid var(--border);border-radius:.5rem;padding:.75rem}
  article :is(dl,p,pre,h4),h3,section>p{margin:0}
  dd{margin-left:0;overflow-wrap:anywhere}
  pre{max-width:100%;overflow:auto}
</style>
