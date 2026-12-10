<script lang="ts">
  import { Button } from '@victframework/ui-svelte/catalog/button';
  import type { Stage02Port, Stage02View } from './stage02-port';

  let { port }: { port: Stage02Port } = $props();
  let view = $state.raw<Stage02View>();
  let busy = $state(false);
  let error = $state('');
  let sequence = 0;
  let lastPort: Stage02Port | undefined;
  const states: Record<Stage02View['activity'][number]['status'], string> = {
    completed: 'Completed', missed: 'Missed', failed: 'Failed', uncertain: 'Outcome unknown', paused: 'Paused',
  };
  let results = $derived((view?.activity ?? []).toSorted((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id)));
  function timeText(value: string) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? 'Time unavailable' : date.toLocaleString(undefined, {
      dateStyle: 'medium', timeStyle: 'short',
    });
  }
  async function refresh(host: Stage02Port = port) {
    if (lastPort !== host) {
      view = undefined;
      lastPort = host;
    }
    const key = ++sequence;
    busy = true;
    error = '';
    try {
      const next = await host.read();
      if (host === port && key === sequence && (!view || next.revision >= view.revision)) view = next;
    } catch {
      if (host === port && key === sequence) error = 'Could not load activity. Refresh to try again.';
    } finally {
      if (key === sequence) busy = false;
    }
  }
  $effect(() => { void refresh(port); });
</script>

<section class="activity" aria-label="Workspace activity" aria-busy={busy}>
  <header>
    <p>Check extension runs and see what needs attention.</p>
    <Button.Root type="button" variant="outline" disabled={busy} onclick={() => void refresh()}>Refresh</Button.Root>
  </header>
  {#if error}<p role="alert">{error}</p>{/if}
  {#if busy && !view}<p role="status">Loading activity…</p>{/if}
  {#if view}
    {#if results.length}
      <ol>
        {#each results as item (item.id)}
          <li>
            <div class="item-header"><h2>{item.title}</h2><span class:attention={item.status === 'missed' || item.status === 'failed' || item.status === 'uncertain'}>{states[item.status]}</span></div>
            <time datetime={item.at}>{timeText(item.at)}</time>
            {#if item.detail}<p>{item.detail}</p>{/if}
          </li>
        {/each}
      </ol>
    {:else}
      <p role="status">No extension activity yet.</p>
    {/if}
  {/if}
</section>

<style>
  .activity, ol { display: grid; gap: .7rem; }
  header, .item-header { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: .4rem .8rem; }
  ol { margin: 0; padding: 0; list-style: none; }
  li { display: grid; gap: .35rem; min-width: 0; padding: .8rem; border: 1px solid var(--tori-border); border-radius: .7rem; }
  h2, p { margin: 0; overflow-wrap: anywhere; }
  h2 { font-size: .95rem; }
  span, time, p { color: var(--tori-muted-ink); }
  span, time { font-size: .8rem; }
  span.attention { font-weight: 650; color: var(--tori-ink); }
</style>
