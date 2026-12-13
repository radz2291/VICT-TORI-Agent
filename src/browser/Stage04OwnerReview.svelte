<script lang="ts">
  import { tick } from 'svelte';
  import { Button } from '@victframework/ui-svelte/catalog/button';
  import { stage04OwnerReviewEndpoint, type Stage04OwnerReviewView } from '../stage04/operator/owner-port';

  let { active, refreshKey, onActivation, ownerReviewId }: { active: boolean; refreshKey: number; onActivation?: () => void; ownerReviewId?:string } = $props();
  let review = $state.raw<Stage04OwnerReviewView>();
  let unavailable = $state(false);
  let busy = $state(false);
  let readError = $state(false);
  let canPrepareRollback = $state(false);
  let outcome = $state('');
  let refused = $state<{id: string; hash: string}>();
  let feedback = $state<HTMLElement>();
  const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  let excluded = $derived(refused && review?.id === refused.id && review.hash === refused.hash);

  function display(value: unknown) {
    if (value === undefined || value === null || (typeof value === 'object' && !Object.keys(value).length)) return 'None declared.';
    return typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  }

  async function refresh(signal?: AbortSignal) {
    readError = false;
    try {
      const response = await fetch(stage04OwnerReviewEndpoint+(ownerReviewId?'?'+new URLSearchParams({id:ownerReviewId}):''), { cache: 'no-store', credentials: 'same-origin', redirect: 'error', signal });
      if (signal?.aborted) return;
      if (response.status === 404) { unavailable = true; review = undefined; return; }
      if (!response.ok) throw new Error('Could not load review');
      const body = await response.json() as {review?: Stage04OwnerReviewView | null; canPrepareRollback?: true};
      if (signal?.aborted) return;
      unavailable = false;
      canPrepareRollback = body.canPrepareRollback === true;
      review = body.review && (!ownerReviewId || ownerReviewId===body.review.id) ? body.review : undefined;
    } catch {
      if (!signal?.aborted) { readError = true; review = undefined; }
    }
  }

  $effect(() => {
    if (!active) return;
    void refreshKey;
    void ownerReviewId;
    const request = new AbortController();
    void refresh(request.signal);
    return () => request.abort();
  });

  async function prepareRollback() {
    if (!canPrepareRollback || busy) return;
    busy = true;
    outcome = '';
    try {
      const response = await fetch(stage04OwnerReviewEndpoint, {
        method: 'POST', credentials: 'same-origin', redirect: 'error', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({kind: 'prepare-rollback'}),
      });
      const body = await response.json() as {review?: Stage04OwnerReviewView};
      if (!response.ok || body.review?.kind !== 'rollback') throw Error('Could not prepare rollback');
      review = body.review;
    } catch {
      outcome = 'Could not prepare a rollback for the current extension selection.';
      await refresh();
    } finally {
      busy = false;
    }
  }

  async function approve() {
    const current = review;
    if (!current || busy || excluded) return;
    if (current.expiresAt <= Date.now()) {
      refused = current;
      outcome = 'This review expired. Ask Tori to prepare a fresh review.';
      await refresh();
      return;
    }
    busy = true;
    outcome = '';
    try {
      const response = await fetch(stage04OwnerReviewEndpoint, {
        method: 'POST', credentials: 'same-origin', redirect: 'error', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({id: current.id, hash: current.hash}),
      });
      const body = await response.json() as {status?: string};
      refused = current;
      if (response.ok && body.status === 'ready') {
        outcome = current.kind === 'rollback' ? 'Previous release restored.' : 'Extension installed.';
        onActivation?.();
      } else if (response.ok && body.status === 'historical') {
        outcome = 'That review was already recorded. It did not change the current release.';
      } else if (response.status === 409) {
        outcome = 'This review is no longer current. Check the refreshed details before approving anything.';
      } else if (response.status === 401 || response.status === 403) {
        outcome = 'You can’t approve this change in the current workspace.';
      } else if (response.status === 503 && body.status === 'selected-unavailable') {
        outcome = 'The release was selected but is not running. Do not approve it again. Check the current workspace before continuing.';
        onActivation?.();
      } else {
        outcome = 'Tori couldn’t confirm the result. Check the current workspace before approving anything else.';
      }
      await refresh();
    } catch {
      refused = current;
      outcome = 'Tori couldn’t confirm the result. Check the current workspace before approving anything else.';
      await refresh();
    } finally {
      busy = false;
      await tick();
      feedback?.focus();
    }
  }
</script>

{#if outcome || (!unavailable && (review || readError || ownerReviewId || canPrepareRollback))}
  <section class="candidate" aria-labelledby="stage04-review-title" aria-busy={busy}>
    <h3 id="stage04-review-title">Built extension review</h3>
    {#if outcome}<p role="status" tabindex="-1" bind:this={feedback}>{outcome}</p>{/if}
    {#if readError}
      <p role="alert">Could not load the extension review.</p>
      <Button.Root type="button" variant="outline" disabled={busy} onclick={() => void refresh()}>Refresh review</Button.Root>
    {/if}
    {#if ownerReviewId && !review && !readError}<p role="status">That exact installation review is unavailable.</p>{/if}
    {#if canPrepareRollback && (!review || excluded)}
      <Button.Root type="button" variant="outline" disabled={busy} onclick={() => void prepareRollback()}>Review rollback</Button.Root>
    {/if}
    {#if review && !excluded}
      <p>Review this exact candidate before {review.kind === 'install' ? 'installing it' : 'restoring the previous release'}.</p>
      <dl>
        <dt>Package</dt><dd>{review.candidateId} · revision {review.revision}</dd>
        <dt>Package fingerprint</dt><dd><code>{review.candidateDigest}</code></dd>
        <dt>Current release</dt><dd><code>{review.release}</code> · selection {review.occurrence}</dd>
        <dt>Proposed release</dt><dd><code>{review.targetRelease}</code></dd>
        <dt>Review expires</dt><dd><time datetime={new Date(review.expiresAt).toISOString()}>{date.format(review.expiresAt)}</time></dd>
        <dt>Granted access</dt><dd>{review.grantedCapabilities.length ? review.grantedCapabilities.join(', ') : 'None'}</dd>
        <dt>Configuration changes</dt><dd><div class="change">{display(review.configDiff)}</div></dd>
        <dt>Saved data</dt><dd><div class="change">{display(review.dataTransition)}</div></dd>
      </dl>
      <div class="actions">
        <Button.Root type="button" disabled={busy} onclick={() => void approve()}>
          {busy ? 'Submitting approval…' : review.kind === 'install' ? 'Approve installation' : 'Approve rollback'}
        </Button.Root>
      </div>
    {/if}
  </section>
{/if}

<style>
  .candidate { display: grid; gap: .65rem; border: 1px solid var(--tori-border); border-radius: .5rem; padding: .95rem; }
  h3, p, dl, dd { margin: 0; }
  h3 { font-size: .95rem; }
  p, dt { color: var(--tori-muted-ink); }
  dl { display: grid; grid-template-columns: minmax(6.5rem, 9.5rem) minmax(0, 1fr); gap: .3rem .65rem; font-size: .83rem; }
  dd { overflow-wrap: anywhere; }
  .change { white-space: pre-wrap; }
  .actions { justify-self: start; }
  [role="alert"] { color: var(--tori-danger-ink); }
  @media (max-width: 460px) {
    dl { grid-template-columns: minmax(0, 1fr); gap: .18rem; }
    dd + dt { margin-top: .3rem; }
  }
</style>
