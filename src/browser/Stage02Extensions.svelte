<script lang="ts">
  import { tick } from 'svelte';
  import { Button } from '@victframework/ui-svelte/catalog/button';
  import type { Stage02Intent, Stage02Port, Stage02View } from './stage02-port';

  type Entry = Stage02View['entries'][number];
  type Intent = Stage02Intent extends infer T ? T extends { expectedRevision: number } ? Omit<T, 'expectedRevision'> : never : never;
  let { port, active }: { port: Stage02Port; active: boolean } = $props();
  let view = $state.raw<Stage02View>();
  let loading = $state(false);
  let busy = $state(false);
  let error = $state('');
  let notice = $state('');
  let reviewHeading = $state<HTMLHeadingElement>();
  let reviewTrigger: HTMLElement | undefined;
  let sequence = 0;
  let lastPort: Stage02Port | undefined;

  const labels: Record<Entry['state'], string> = {
    available: 'Available', enabled: 'Enabled', paused: 'Paused', removed: 'Removed', unavailable: 'Unavailable',
  };
  const changes = { enable: 'Enable', upgrade: 'Upgrade', remove: 'Remove' } as const;
  const failures = {
    prepare: 'Could not prepare the change.', approve: 'Could not confirm the change.',
    withdraw: 'Could not withdraw the candidate.', pause: 'Could not confirm that the schedule paused.',
    resume: 'Could not confirm that the schedule resumed.', run: 'Could not confirm that the run started.',
  } as const;
  function accept(next: Stage02View) {
    if (!view || next.revision >= view.revision) view = next;
  }
  async function refresh(host: Stage02Port = port, clearError = true) {
    if (lastPort !== host) {
      view = undefined;
      lastPort = host;
    }
    const key = ++sequence;
    loading = true;
    if (clearError) error = '';
    try {
      const next = await host.read();
      if (key === sequence && host === port) accept(next);
    } catch {
      if (key === sequence && host === port) error ||= 'Could not load extensions. Refresh to try again.';
    } finally {
      if (key === sequence) loading = false;
    }
  }
  $effect(() => {
    if (active) void refresh(port);
  });
  async function command(intent: Intent, trigger?: EventTarget | null) {
    if (!view || view.restartRequired || busy || loading) return;
    const host = port;
    const current = view;
    busy = true;
    error = '';
    notice = '';
    if (intent.kind === 'prepare' && trigger instanceof HTMLElement) reviewTrigger = trigger;
    try {
      const next = await host.command({ ...intent, expectedRevision: current.revision } as Stage02Intent);
      if (host !== port) return;
      accept(next);
      if (intent.kind === 'prepare' && next.candidate) {
        await tick();
        reviewHeading?.focus();
      } else if (intent.kind === 'withdraw' || intent.kind === 'approve') {
        notice = intent.kind === 'withdraw' ? 'Candidate withdrawn.' : next.restartRequired ? '' : 'Review submitted. Check the selected extension below.';
        busy = false;
        await tick();
        if (reviewTrigger?.isConnected) reviewTrigger.focus();
      } else if (intent.kind === 'run') {
        notice = 'Run requested. Check Activity for the outcome.';
      }
    } catch (failure) {
      if (host !== port) return;
      const code = failure instanceof Error ? (failure as Error & {code?: string}).code : undefined;
      const advice = code === 'STALE' ? 'The workspace changed. Review the refreshed state before trying again.'
        : code === 'DENIED' ? 'This action is not allowed in the current workspace.'
        : code === 'BUSY' ? 'Another extension change is in progress.'
        : 'Check the latest state before trying again.';
      error = failures[intent.kind] + ' ' + advice;
      await refresh(host, false);
    } finally {
      busy = false;
    }
  }
</script>

<section class="extensions" aria-labelledby="extension-title" aria-busy={loading || busy}>
  <header>
    <div><h2 id="extension-title">Workspace extensions</h2><p>Choose what can run in this workspace and review its access before enabling it.</p></div>
    <Button.Root type="button" variant="outline" disabled={busy || loading} onclick={() => void refresh()}>Refresh</Button.Root>
  </header>
  {#if view?.restartRequired}<p role="status">Restart Tori to continue, then check the selected release. Changes are paused until restart.</p>{/if}
  {#if error}<p role="alert">{error}</p>{/if}
  {#if notice}<p role="status" class="notice">{notice}</p>{/if}
  {#if !view && loading}<p role="status">Loading extensions…</p>{/if}
  {#if view?.candidate}
    {@const candidate = view.candidate}
    <section class="review" aria-labelledby="extension-review-title">
      <h3 id="extension-review-title" tabindex="-1" bind:this={reviewHeading}>{changes[candidate.action]} {candidate.title}?</h3>
      <p>Review the exact candidate before approving this change.</p>
      <dl>
        <dt>Package version</dt><dd>{candidate.version}</dd>
        <dt>VICT release</dt><dd><code>{candidate.releaseVersion}</code></dd>
        <dt>Package lock</dt><dd><code>{candidate.lockDigest}</code></dd>
        <dt>Requested access</dt><dd>{candidate.access.length ? candidate.access.join(', ') : 'None'}</dd>
      </dl>
      <div class="actions">
        <Button.Root type="button" variant="outline" disabled={busy || loading || view?.restartRequired}
          onclick={() => void command({ kind: 'withdraw', candidateId: candidate.id })}>Withdraw</Button.Root>
        <Button.Root type="button" disabled={busy || loading || view?.restartRequired}
          onclick={() => void command({ kind: 'approve', candidateId: candidate.id })}>Approve {changes[candidate.action].toLowerCase()}</Button.Root>
      </div>
    </section>
  {/if}
  {#if view}
    {#if view.entries.length}
      <ul class="entries">
        {#each view.entries as entry (entry.id)}
          <li>
            <div class="entry-title"><h3>{entry.title}</h3><span class="state">{labels[entry.state]}</span></div>
            <p>{entry.description}</p>
            <dl>
              <dt>Version</dt><dd>{entry.version}</dd>
              <dt>Schedule</dt><dd>{entry.scheduleLabel}</dd>
              <dt>{entry.state === 'enabled' || entry.state === 'paused' ? 'Access' : 'Requested access'}</dt>
              <dd>{entry.access.length ? entry.access.join(', ') : 'None'}</dd>
            </dl>
            <div class="actions">
              {#if entry.state === 'available' || entry.state === 'removed'}
                <Button.Root type="button" variant="outline" aria-label={'Review enable for ' + entry.title}
                  disabled={busy || loading || !!view.candidate || view.restartRequired}
                  onclick={(event) => void command({ kind: 'prepare', action: 'enable', extensionId: entry.id }, event.currentTarget)}>Review enable</Button.Root>
              {:else if entry.state === 'enabled' || entry.state === 'paused'}
                <Button.Root type="button" variant="outline" aria-label={'Run ' + entry.title + ' now'}
                    disabled={busy || loading || !!view.candidate || view.restartRequired} onclick={() => void command({ kind: 'run', extensionId: entry.id })}>Run now</Button.Root>
                {@const policy = entry.state === 'paused' ? 'resume' : 'pause'}
                <Button.Root type="button" variant="outline" aria-label={(policy === 'pause' ? 'Pause ' : 'Resume ') + entry.title}
                  disabled={busy || loading || !!view.candidate || view.restartRequired} onclick={() => void command({ kind: policy, extensionId: entry.id })}>{policy === 'pause' ? 'Pause schedule' : 'Resume schedule'}</Button.Root>
                {#if entry.upgradeVersion}
                  <Button.Root type="button" variant="outline" aria-label={'Review upgrade for ' + entry.title}
                    disabled={busy || loading || !!view.candidate || view.restartRequired}
                    onclick={(event) => void command({ kind: 'prepare', action: 'upgrade', extensionId: entry.id }, event.currentTarget)}>Review upgrade to {entry.upgradeVersion}</Button.Root>
                {/if}
                <Button.Root type="button" variant="ghost" aria-label={'Review removal of ' + entry.title}
                  disabled={busy || loading || !!view.candidate || view.restartRequired}
                  onclick={(event) => void command({ kind: 'prepare', action: 'remove', extensionId: entry.id }, event.currentTarget)}>Review removal</Button.Root>
              {/if}
            </div>
          </li>
        {/each}
      </ul>
    {:else}
      <p>No extensions are available in this workspace.</p>
    {/if}
  {/if}
</section>

<style>
  .extensions { display: grid; gap: .8rem; }
  header, .entry-title { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: .45rem .8rem; }
  h2, h3, p, dl, dd { margin: 0; }
  h2 { font-size: 1rem; } h3 { font-size: .95rem; }
  p, dt { color: var(--tori-muted-ink); }
  .review, li { display: grid; gap: .55rem; border: 1px solid var(--tori-border); border-radius: .7rem; padding: .8rem; }
  .review { border-color: var(--tori-primary); }
  .entries { display: grid; gap: .65rem; padding: 0; margin: 0; list-style: none; }
  dl { display: grid; grid-template-columns: 7.5rem minmax(0,1fr); gap: .25rem .6rem; font-size: .83rem; }
  dd, code { overflow-wrap: anywhere; }
  .actions { display: flex; flex-wrap: wrap; gap: .4rem; }
  .state { font-size: .78rem; color: var(--tori-muted-ink); }
  .notice { color: var(--tori-selected-ink); }
</style>
