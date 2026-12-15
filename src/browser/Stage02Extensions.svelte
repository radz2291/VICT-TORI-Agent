<script lang="ts">
  import ArrowLeft from '@lucide/svelte/icons/arrow-left';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import Puzzle from '@lucide/svelte/icons/puzzle';
  import { tick } from 'svelte';
  import McpFixtureCatalog from './McpFixtureCatalog.svelte';
  import type { McpReviewCommand } from '../host/mcp-fixture-catalog';
  import { Button } from '@victframework/ui-svelte/catalog/button';
  import type { ReviewedMcpIntent, Stage02Intent, Stage02Port, Stage02View } from './stage02-port';

  type Entry = Stage02View['entries'][number];
  type Intent = Stage02Intent extends infer T ? T extends { expectedRevision: number } ? Omit<T, 'expectedRevision'> : never : never;
  let { port, active, onActivation }: { port: Stage02Port; active: boolean; onActivation?: () => void } = $props();
  let view = $state.raw<Stage02View>();
  let loading = $state(false);
  let busy = $state(false);
  let togglePending = $state<{ id: string; kind: 'disable' | 'reenable' }>();
  let error = $state('');
  let notice = $state('');
  let selectedId = $state<string>();
  let selected = $derived(view?.entries.find(entry => entry.id === selectedId));
  let listHeading = $state<HTMLHeadingElement>();
  let detailHeading = $state<HTMLHeadingElement>();
  let listRoot = $state<HTMLUListElement>();
  let reviewHeading = $state<HTMLHeadingElement>();
  let mcpReviewHeading = $state<HTMLHeadingElement>();
  let mcpPanelHeading = $state<HTMLHeadingElement>();
  let reviewTrigger: HTMLElement | undefined;
  let sequence = 0;
  let lastPort: Stage02Port | undefined;

  const labels: Record<Entry['state'], string> = {
    available: 'Available', enabled: 'Enabled', paused: 'Paused', disabled: 'Disabled', removed: 'Removed', unavailable: 'Unavailable',
  };
  const changes = { enable: 'Enable', upgrade: 'Upgrade', remove: 'Remove' } as const;
  const failures = {
    prepare: 'Could not prepare the change.', approve: 'Could not confirm the change.',
    withdraw: 'Could not withdraw the candidate.', pause: 'Could not confirm that the schedule paused.',
    resume: 'Could not confirm that the schedule resumed.', disable: 'Could not confirm that the extension turned off.',
    reenable: 'Could not confirm that the extension turned on.', run: 'Could not confirm that the run started.',
  } as const;
  function accept(next: Stage02View) {
    if (!view || next.revision >= view.revision) view = next;
  }
  async function refresh(host: Stage02Port = port, clearError = true) {
    if (lastPort !== host) {
      view = undefined;
      lastPort = host;
      selectedId = undefined;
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
  async function openDetail(id: string) {
    selectedId = id;
    await tick();
    detailHeading?.focus();
  }
  async function backToList() {
    const previous = selectedId;
    selectedId = undefined;
    await tick();
    const row = previous && listRoot?.querySelector<HTMLElement>(`[data-extension="${CSS.escape(previous)}"]`);
    if (row) row.focus(); else listHeading?.focus();
  }
  function fixedTargetName(target: 'a' | 'b') {
    return target === 'a' ? 'Fixture A: local process' : 'Fixture B: local loopback';
  }
  async function reviewMcp(intent: ReviewedMcpIntent) {
    const host = port;
    const current = view;
    if (!current?.reviewedMcp || !host.reviewMcpConnection || current.restartRequired || busy || loading ||
        selected?.id !== 'tori.mcp-fictional-reviewed-pilot' || selected.state !== 'enabled') return;
    busy = true;
    error = '';
    notice = '';
    try {
      const next = await host.reviewMcpConnection(intent);
      if (host !== port) return;
      accept(next);
      if (intent.kind === 'prepare-reviewed-mcp' && next.reviewedMcp?.pending) {
        await tick();
        mcpReviewHeading?.focus();
      } else if (intent.kind === 'approve-reviewed-mcp' && next.reviewedMcp?.active) {
        notice = 'Fictional connection approved. Tool access still requires a separate grant.';
        onActivation?.();
        await tick();
        mcpPanelHeading?.focus();
      }
    } catch (failure) {
      if (host !== port) return;
      const code = failure instanceof Error ? (failure as Error & {code?: string}).code : undefined;
      error = code === 'STALE' ? 'This connection review is stale. Review the refreshed state before approving.'
        : 'Could not confirm the fictional connection change. Check the refreshed state.';
      await refresh(host, false);
    } finally {
      busy = false;
    }
  }
  async function catalogCommand(intent: McpReviewCommand) {
    const host = port;
    if (!view?.mcpFixtureCatalog || !host.commandMcpFixtureCatalog || view.restartRequired || busy || loading ||
        selected?.id !== 'tori.mcp-fictional-reviewed-pilot' || selected.state !== 'enabled') return;
    busy = true;
    error = '';
    notice = '';
    try {
      const next = await host.commandMcpFixtureCatalog(intent);
      if (host !== port) return;
      accept(next);
      notice = intent.kind === 'prepare' ? 'Review the connection before approving it.'
        : intent.kind === 'approve' ? 'Connection approved. No test was run and no tool access was granted.'
        : intent.kind === 'test' ? 'The fixture connection test passed.'
        : 'Connection disconnected.';
    } catch (failure) {
      if (host !== port) return;
      const code = failure instanceof Error ? (failure as Error & {code?: string}).code : undefined;
      error = code === 'STALE' ? 'This connection review changed. Check the latest revision.'
        : 'Could not confirm the fixture connection request.';
      await refresh(host, false);
    } finally {
      busy = false;
    }
  }
  async function command(intent: Intent, trigger?: EventTarget | null) {
    if (!view || view.restartRequired || busy || loading) return;
    const host = port;
    const current = view;
    busy = true;
    if (intent.kind === 'disable' || intent.kind === 'reenable') togglePending = { id: intent.extensionId, kind: intent.kind };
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
        if (intent.kind === 'approve' && !next.restartRequired) onActivation?.();
        notice = intent.kind === 'withdraw' ? 'Candidate withdrawn.' : next.restartRequired ? '' : 'Review submitted. Check the selected extension below.';
        busy = false;
        await tick();
        if (reviewTrigger?.isConnected && !next.restartRequired) reviewTrigger.focus();
        else detailHeading?.focus();
      } else if (intent.kind === 'run') {
        notice = 'Run requested. Check Activity for the outcome.';
      } else if (intent.kind === 'disable' || intent.kind === 'reenable') {
        const entry = next.entries.find(item => item.id === intent.extensionId);
        const applied = intent.kind === 'disable' ? entry?.state === 'disabled'
          : entry?.state === 'enabled' || entry?.state === 'paused';
        onActivation?.();
        if (applied) notice = intent.kind === 'disable' ? 'Extension turned off.' : 'Extension turned on.';
        else error = failures[intent.kind] + ' Check the latest state before trying again.';
        // The same toggle keeps focus. Its pending state is aria-disabled
        // (command() guards duplicates) instead of removing it from focus.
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
      togglePending = undefined;
    }
  }
</script>

<section class="extensions" aria-labelledby="extension-title" aria-busy={loading || busy}>
  {#if selectedId}
    <Button.Root type="button" variant="outline" class="extension-back" onclick={() => void backToList()} disabled={busy}>
      <ArrowLeft size={16} aria-hidden="true" /> Back to extensions
    </Button.Root>
    <header class="detail-header">
      <div>
        <h2 id="extension-title" tabindex="-1" bind:this={detailHeading}>{selected?.title ?? 'Extension unavailable'}</h2>
        {#if selected}<p>{selected.description}</p>{/if}
      </div>
      {#if selected}<span class="badge" class:enabled={selected.state === 'enabled'}>{labels[selected.state]}</span>{/if}
    </header>
  {:else}
    <header>
      <div><h2 id="extension-title" tabindex="-1" bind:this={listHeading}>Workspace extensions</h2><p>Choose what can run in this workspace and review its access before enabling it.</p></div>
      <Button.Root type="button" variant="outline" disabled={busy || loading} onclick={() => void refresh()}>Refresh</Button.Root>
    </header>
  {/if}
  {#if view?.restartRequired}<p role="status">Restart Tori to continue, then check the selected release. Changes are paused until restart.</p>{/if}
  {#if error}<p role="alert">{error}</p>{/if}
  {#if notice}<p role="status" class="notice">{notice}</p>{/if}
  {#if !view && loading}<p role="status">Loading extensions…</p>{/if}
  {#if togglePending}<p role="status" class="notice">{togglePending.kind === 'disable' ? 'Turning extension off…' : 'Turning extension on…'}</p>{/if}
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
  {#if selected}
    {@const entry = selected}
    {@const locked = busy || loading || !!view?.candidate || !!view?.restartRequired}
    {@const running = entry.state === 'enabled' || entry.state === 'paused'}
    {@const installed = running || entry.state === 'disabled'}
    {@const changingThis = togglePending?.id === entry.id}
    <dl>
      <dt>Version</dt><dd>{entry.version}</dd>
      {#if entry.scheduleLabel}<dt>Schedule</dt><dd>{entry.scheduleLabel}</dd>{/if}
      <dt>{installed ? 'Approved access' : 'Requested access'}</dt>
      <dd>{entry.access.length ? entry.access.join(', ') : 'None'}</dd>
    </dl>
    {#if entry.id === 'tori.mcp-fictional-reviewed-pilot' && entry.state === 'enabled' && view?.reviewedMcp && port.reviewMcpConnection}
      {@const connection = view.reviewedMcp}
      <section class="review" aria-labelledby="fictional-mcp-title">
        <h3 id="fictional-mcp-title" tabindex="-1" bind:this={mcpPanelHeading}>Fictional MCP connection</h3>
        <p>Development fixture only. These are fixed local targets. No passwords or addresses can be entered here.</p>
        {#if connection.active}
          <dl>
            <dt>Active target</dt><dd>{fixedTargetName(connection.active.target)}</dd>
            <dt>Active connection revision</dt><dd>{connection.active.revision}</dd>
          </dl>
        {:else}
          <p>No connection is approved for this activation.</p>
        {/if}
        <p>Connection approval does not grant any agent access. After a change, grant access separately in Settings → Tools.</p>
        <div class="actions">
          {#if connection.active?.target !== 'a'}
            <Button.Root type="button" variant="outline" disabled={locked}
              onclick={() => void reviewMcp({kind:'prepare-reviewed-mcp',expectedRevision:connection.revision,target:'a'})}>Review Fixture A</Button.Root>
          {/if}
          {#if connection.active?.target !== 'b'}
            <Button.Root type="button" variant="outline" disabled={locked}
              onclick={() => void reviewMcp({kind:'prepare-reviewed-mcp',expectedRevision:connection.revision,target:'b'})}>Review Fixture B</Button.Root>
          {/if}
        </div>
        {#if connection.pending}
          {@const pending = connection.pending}
          <section aria-labelledby="fictional-mcp-candidate">
            <h4 id="fictional-mcp-candidate" tabindex="-1" bind:this={mcpReviewHeading}>Review {fixedTargetName(pending.target)}</h4>
            <p>The current connection and grants stay unchanged until you approve this exact review.</p>
            <dl>
              <dt>Proposed connection revision</dt><dd>{pending.revision}</dd>
              <dt>Protocol</dt><dd>MCP {pending.descriptor.protocol}</dd>
              <dt>Allowed operation</dt><dd>Read one fictional status marker</dd>
              <dt>Connection fingerprint</dt><dd><code>{pending.fingerprint}</code></dd>
              <dt>VICT release</dt><dd><code>{pending.release}</code></dd>
              <dt>Selection occurrence</dt><dd>{pending.occurrence}</dd>
              <dt>Approval expires</dt><dd>{new Date(pending.expiresAt).toLocaleString()}</dd>
            </dl>
            <Button.Root type="button" disabled={locked}
              onclick={() => void reviewMcp({kind:'approve-reviewed-mcp',candidateId:pending.nonce})}>Approve {fixedTargetName(pending.target)}</Button.Root>
          </section>
        {/if}
      </section>
    {/if}
    {#if entry.id === 'tori.mcp-fictional-reviewed-pilot' && entry.state === 'enabled' && view?.mcpFixtureCatalog?.entries.length && port.commandMcpFixtureCatalog}
      <McpFixtureCatalog catalog={view.mcpFixtureCatalog} disabled={locked} command={catalogCommand} />
    {/if}
    <div class="actions">
      {#if entry.state === 'available' || entry.state === 'removed'}
        <Button.Root type="button" variant="outline" aria-label={'Review enable for ' + entry.title}
          disabled={locked}
          onclick={(event) => void command({ kind: 'prepare', action: 'enable', extensionId: entry.id }, event.currentTarget)}>Review enable</Button.Root>
      {:else if installed}
        {#if running && entry.scheduleLabel}
          {@const policy = entry.state === 'paused' ? 'resume' : 'pause'}
          <Button.Root type="button" variant="outline" aria-label={'Run ' + entry.title + ' now'} disabled={locked}
            onclick={() => void command({ kind: 'run', extensionId: entry.id })}>Run now</Button.Root>
          <Button.Root type="button" variant="outline" aria-label={(policy === 'pause' ? 'Pause ' : 'Resume ') + entry.title} disabled={locked}
            onclick={() => void command({ kind: policy, extensionId: entry.id })}>{policy === 'pause' ? 'Pause schedule' : 'Resume schedule'}</Button.Root>
        {/if}
        <Button.Root type="button" variant="outline" aria-label={(running ? 'Disable ' : 'Enable ') + entry.title}
          aria-disabled={changingThis || undefined} disabled={locked && !changingThis}
          onclick={() => void command({ kind: running ? 'disable' : 'reenable', extensionId: entry.id })}>
          {changingThis ? (togglePending?.kind === 'disable' ? 'Turning off…' : 'Turning on…') : running ? 'Disable' : 'Enable'}
        </Button.Root>
        {#if entry.upgradeVersion}
          <Button.Root type="button" variant="outline" aria-label={'Review upgrade for ' + entry.title} disabled={locked}
            onclick={(event) => void command({ kind: 'prepare', action: 'upgrade', extensionId: entry.id }, event.currentTarget)}>Review upgrade to {entry.upgradeVersion}</Button.Root>
        {/if}
        <Button.Root type="button" variant="ghost" aria-label={'Review removal of ' + entry.title} disabled={locked}
          onclick={(event) => void command({ kind: 'prepare', action: 'remove', extensionId: entry.id }, event.currentTarget)}>Review removal</Button.Root>
      {/if}
    </div>
  {:else if view && !selectedId}
    {#if view.entries.length}
      <ul class="entries" aria-label="Extensions" bind:this={listRoot}>
        {#each view.entries as entry (entry.id)}
          <li>
            <Button.Root type="button" class="extension-row" data-extension={entry.id} onclick={() => void openDetail(entry.id)} disabled={busy}>
              <span class="extension-label"><Puzzle size={16} aria-hidden="true" />
                <span><strong>{entry.title}</strong><small>{entry.description}</small></span>
              </span>
              <span class="row-trailing"><span class="badge" class:enabled={entry.state === 'enabled'}>{labels[entry.state]}</span><ChevronRight size={16} aria-hidden="true" /></span>
            </Button.Root>
          </li>
        {/each}
      </ul>
    {:else}
      <p>No extensions are available in this workspace.</p>
    {/if}
  {/if}
</section>

<style>
  .extensions { display: grid; gap: .9rem; }
  header { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: .45rem .8rem; }
  h2, h3, p, dl, dd { margin: 0; }
  h2 { font-size: 1.25rem; overflow-wrap: anywhere; }
  h3 { font-size: .95rem; }
  p, dt { color: var(--tori-muted-ink); }
  .detail-header { padding-block: .25rem 1rem; border-bottom: 1px solid var(--tori-border); }
  .detail-header p { margin-top: .2rem; font-size: .8rem; }
  .extensions :global(.extension-back) { justify-self: start; gap: .45rem; font-size: .82rem; }
  .review { display: grid; gap: .55rem; border: 1px solid var(--tori-primary); border-radius: .7rem; padding: .8rem; }
  .entries { padding: 0; margin: 0; list-style: none; border-top: 1px solid var(--tori-border); }
  .entries li { border-bottom: 1px solid var(--tori-border); }
  .extensions :global(.extension-row) { display: flex; justify-content: space-between; gap: .6rem; min-height: 3.5rem; width: 100%; padding: .6rem .75rem; box-shadow: none; border: 0; border-radius: 0; background: transparent; color: var(--tori-ink); text-align: left; white-space: normal; }
  .extensions :global(.extension-row:hover) { background: var(--tori-muted); }
  .extensions :global(.extension-row:focus-visible) { outline-offset: -3px; }
  .extension-label, .row-trailing { display: flex; align-items: center; gap: .6rem; }
  .extension-label { min-width: 0; color: var(--tori-selected-ink); font-size: .88rem; overflow-wrap: anywhere; }
  .extension-label :global(svg), .row-trailing { flex: none; }
  .extension-label small { display: block; color: var(--tori-muted-ink); font-size: .72rem; margin-top: .1rem; }
  .row-trailing { color: var(--tori-muted-ink); }
  .badge { background: var(--tori-muted); color: var(--tori-selected-ink); font-size: .72rem; line-height: 1.25; border-radius: 1rem; padding: .15rem .45rem; }
  .badge.enabled { background: var(--tori-selected); }
  dl { display: grid; grid-template-columns: minmax(5rem, 7.5rem) minmax(0, 1fr); gap: .25rem .6rem; font-size: .83rem; }
  dd, code { overflow-wrap: anywhere; }
  .actions { display: flex; flex-wrap: wrap; gap: .4rem; }
  .notice { color: var(--tori-selected-ink); }
  [role="alert"] { color: var(--tori-danger-ink); }
  @media (hover:hover) and (pointer:fine) and (min-width:701px) {
    .extensions :global(.extension-row) { min-height: 3.1rem; padding-block: .55rem; }
  }
</style>
