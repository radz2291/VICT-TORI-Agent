<script lang="ts">
  import { onMount, tick } from 'svelte';
  import type {WorkspaceExtensionSurface} from '../../../src/extensions/ui-contract.ts';
  import {clearBriefDraft,keepBriefDraft,recoverBriefDraft} from './recoverable-brief';
  import { b1CatalogDescriptors, b1CatalogImplementations, DocumentHost } from '@victframework/ui-svelte';
  import { Button } from '@victframework/ui-svelte/catalog/button';
  import type { UiValue } from '@victframework/ui';
  import {
    sceneReviewArtifactActions as actions, type SceneReviewActionResult, type SceneReviewDocument,
    type SceneReviewIntent, type SceneReviewPort,
  } from './scene-review-port';
  import { readSceneBrief, readSceneBriefChanges, type SceneBrief } from './scene-review-artifact-http-port';

  let { surface, sessionId, artifactId, document, port, close }: {
    surface:WorkspaceExtensionSurface;
    sessionId: string; artifactId: string; document: SceneReviewDocument;
    port: SceneReviewPort; close: () => void;
  } = $props();
  const allowed = new Set(['vict.catalog.radio-group@1', 'vict.catalog.switch@1']);
  const descriptors = b1CatalogDescriptors.filter(item => allowed.has(item.id + '@' + item.revision));
  const implementations = b1CatalogImplementations.filter(item => allowed.has(item.extensionId + '@' + item.revision));
  let documentValid = $derived(document.plan.documentId === 'tori.scene-review.brief' &&
    document.plan.revision === '1' && document.plan.sourceDigest === document.release.uiSourceDigest &&
    Array.isArray(document.plan.extensions) && Array.isArray(document.plan.diagnostics) &&
    !document.plan.diagnostics.some(item => item.severity === 'error') &&
    document.plan.extensions.every(item => allowed.has(item.extensionId + '@' + item.revision)) &&
    [...allowed].every(key => document.plan.extensions.some(item => item.extensionId + '@' + item.revision === key)));
  const alive = new AbortController();
  let head = $state.raw<SceneBrief>();
  let shown = $state.raw<SceneBrief>();
  let editor = $state<{ base: number; baseline: string; text: string }>();
  let followHead = $state(true);
  let observing = $state(false);
  let cursor = $state(0);
  let notice = $state('');
  let problem = $state('');
  let confirmingConflict = $state(false);
  let loading = $state(true);
  let busy = $state(false);
  let readingVersion = $state(false);
  let denied = $state(false);
  let panelHeading = $state<HTMLHeadingElement>();
  let headSequence = 0, versionSequence = 0, observeEpoch = 0;
  let lastEventId: string | undefined;
  let lastAttempt: { key: string; id: string } | undefined;

  function refuseRead() {
    denied = true;
    head = undefined; shown = undefined; editor = undefined;
    observing = false; observeEpoch += 1; lastAttempt = undefined;
    notice = ''; problem = '';
  }
  function setEditor(brief: SceneBrief, preserve?: string) {
    editor = { base: brief.revision, baseline: brief.content, text: preserve ?? brief.content };
  }
  async function readHead(resetEditor = false, forceFollow = false) {
    const ticket = ++headSequence;
    const result = await readSceneBrief(surface,artifactId, alive.signal);
    if (alive.signal.aborted || ticket !== headSequence) return false;
    loading = false;
    if (result.outcome === 'denied') { refuseRead(); return false; }
    if (result.outcome !== 'ready') { problem ||= 'Could not check the saved brief. Your draft has not been changed.'; return false; }
    const next = result.artifact;
    if (head && next.headRevision < head.headRevision) return false;
    denied = false;
    const recovered=!editor?recoverBriefDraft(sessionId,artifactId):undefined;
    if(recovered&&recovered.text!==next.content){
      editor={...recovered};
      confirmingConflict=recovered.base!==next.headRevision;
      notice='Unsaved draft restored. Nothing was saved.';
    }else if (!editor || resetEditor || (!confirmingConflict && editor.text === editor.baseline && editor.base < next.revision)) {
      if(recovered)clearBriefDraft(sessionId,artifactId);
      setEditor(next);
    }
    if (forceFollow) followHead = true;
    head = next;
    if (followHead || !shown) shown = next;
    if (next.observing !== observing) { observeEpoch += 1; cursor = next.observationCursor; }
    observing = next.observing;
    // The server's cursor is the starting point only when opening or toggling.
    // Refreshing the head may already see a later commit, but must not skip
    // the corresponding event in a subscriber's cursor.
    if (!observing || resetEditor && !lastEventId && cursor === 0) cursor = next.observationCursor;
    return true;
  }
  async function readVersion(revision: number) {
    if (!head?.history.some(row => row.revision === revision) || shown?.revision === revision || busy) return;
    followHead = false;
    const ticket = ++versionSequence;
    readingVersion = true;
    const result = await readSceneBrief(surface,artifactId, alive.signal, revision);
    if (alive.signal.aborted || ticket !== versionSequence) return;
    readingVersion = false;
    if (result.outcome === 'denied') { refuseRead(); return; }
    if (result.outcome !== 'ready') { problem = 'Could not load that revision.'; return; }
    if (head && result.artifact.headRevision > head.headRevision) await readHead();
    if (!denied && !alive.signal.aborted && ticket === versionSequence) shown = result.artifact;
  }

  onMount(() => {
    if (documentValid) void readHead(true);
    void tick().then(() => panelHeading?.focus());
    return () => alive.abort();
  });
  $effect(() => {
    if (!observing || denied || !documentValid) return;
    const epoch = observeEpoch;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      timer = setTimeout(async () => {
        if (stopped || alive.signal.aborted || !observing || epoch !== observeEpoch) return;
        const result = await readSceneBriefChanges(surface,artifactId, cursor, alive.signal);
        if (stopped || alive.signal.aborted || !observing || epoch !== observeEpoch) return;
        if (result.outcome === 'denied') {
          // Pausing in another panel can deny the event stream without
          // revoking the artifact read. Ask the read boundary before hiding it.
          observeEpoch += 1;
          observing = false;
          if (!await readHead()) refuseRead();
          else if (!observing) notice = 'Revision notices paused.';
          return;
        }
        if (result.outcome === 'ready') {
          cursor = Math.max(cursor, result.cursor);
          if (result.event && result.event.eventId !== lastEventId) {
            lastEventId = result.event.eventId;
            notice = 'Revision ' + result.event.revision + ' was saved.';
            await readHead();
          }
        } else {
          // Check whether subscription is now paused or the scope was revoked.
          await readHead();
        }
        if (!stopped && !alive.signal.aborted && observing && epoch === observeEpoch) schedule();
      }, 1100);
    };
    schedule();
    return () => { stopped = true; clearTimeout(timer); };
  });

  let runtimeView = $derived({
    toriBriefArtifactId: artifactId,
    toriBriefBaseRevision: editor?.base ?? 0,
    toriBriefSelectedHeading: readingVersion ? 'Loading revision…' : shown ? 'Revision ' + shown.revision : '',
    toriBriefSelectedContent: readingVersion ? '' : shown?.content ?? '',
    toriBriefVersionOptions: (head?.history ?? []).toSorted((a,b) => b.revision - a.revision)
      .map(item => ({ value: String(item.revision), label: 'Revision ' + item.revision + (item.revision === head?.headRevision ? ' (latest)' : '') })),
  });
  let canUseReviewedBase = $derived(!!editor && !!shown && shown.revision === head?.headRevision && shown.revision > editor.base);
  let stateValues = $derived({
    draftContent: editor?.text ?? '',
    selectedVersion: String(shown?.revision ?? ''),
    observing,
    actionsDisabled: busy || denied || !editor,
    saveDisabled: busy || denied || !editor || editor.text.trim().length === 0 || editor.text === editor.baseline,
  });
  const navigate = () => { /* No document navigation dispatch is declared. */ };
  function onStateChange(key: string, value: UiValue) {
    if (key === 'draftContent' && typeof value === 'string' && editor && !busy) {
      editor = { ...editor, text: value };
      keepBriefDraft(sessionId,artifactId,editor);
    }
    if (key === 'selectedVersion' && typeof value === 'string' && /^[1-9][0-9]*$/.test(value)) void readVersion(Number(value));
  }
  function useReviewedBase() {
    if (!canUseReviewedBase || !shown || !editor || busy) return;
    setEditor(shown, editor.text);
    if(editor)keepBriefDraft(sessionId,artifactId,editor); // Rebase only on the latest version the user reviewed, and keep every draft character.
    confirmingConflict = false; problem = '';
  }
  function requestId(key: string) {
    if (lastAttempt?.key !== key) lastAttempt = { key, id: crypto.randomUUID() };
    return lastAttempt.id;
  }

  async function dispatch(actionId: string, input?: unknown): Promise<SceneReviewActionResult> {
    const snapshot = editor;
    const deniedResult = { ok: false, code: 'SCENE_REVIEW_UNAVAILABLE' } as const;
    if (!snapshot || busy || denied || !head || typeof input !== 'object' || input === null) return deniedResult;
    const values = input as Record<string, unknown>;
    if (values.artifactId !== artifactId) return deniedResult;
    let intent: SceneReviewIntent;
    if (actionId === actions.save && values.baseRevision === snapshot.base && values.content === snapshot.text &&
        snapshot.text.trim() && snapshot.text !== snapshot.baseline) {
      intent = { actionId, input: {
        sessionId, artifactId, baseRevision: snapshot.base, content: snapshot.text,
        requestId: requestId(JSON.stringify([actionId, artifactId, snapshot.base, snapshot.text])),
      } };
    } else if (actionId === actions.observe && typeof values.enabled === 'boolean' && values.enabled !== observing) {
      intent = { actionId, input: {
        sessionId, artifactId, enabled: values.enabled,
        requestId: requestId(JSON.stringify([actionId, artifactId, values.enabled])),
      } };
    } else { return deniedResult; }

    busy = true; problem = ''; notice = '';
    try {
      const result = await port.dispatch(intent);
      if (alive.signal.aborted) return result;
      if (!result.ok) {
        if (result.code === 'ARTIFACT_CONFLICT') {
          confirmingConflict = true;
          problem = 'A newer revision was saved elsewhere. Your draft is kept.';
          await readHead();
        } else if (result.code === 'DENIED' || result.code === 'NOT_FOUND' || result.code === 'ARTIFACT_DENIED') {
          // Recheck scope before continuing to show a previously read artifact.
          if (!await readHead()) refuseRead();
          else problem = 'That change was refused. Your saved brief is unchanged.';
        } else problem = 'That change was not accepted. Your draft is kept.';
        return result;
      }
      lastAttempt = undefined;
      if (intent.actionId === actions.save) {
        clearBriefDraft(sessionId,artifactId);
        confirmingConflict = false;
        if (await readHead(true, true)) notice = 'Revision saved.';
        else if (!denied) problem = 'The save was accepted, but could not load the saved revision. Reopen the brief to check.';
      } else if (typeof result.enabled === 'boolean' && typeof result.cursor === 'number') {
        observeEpoch += 1;
        observing = result.enabled; cursor = result.cursor;
        notice = observing ? 'Watching for committed revisions.' : 'Revision notices paused.';
      }
      return result;
    } catch {
      if (!alive.signal.aborted) problem = 'Could not confirm that change. Your draft is kept.';
      return { ok: false, code: 'SCENE_REVIEW_UNCONFIRMED' };
    } finally { busy = false; }
  }
</script>

<section class="scene-brief" aria-labelledby="scene-brief-heading">
  <header>
    <div>
      <p class="eyebrow">Artifact</p>
      <h2 id="scene-brief-heading" tabindex="-1" bind:this={panelHeading}>{head?.title ?? 'Revision brief'}</h2>
    </div>
    <Button.Root type="button" onclick={close}>Back to Scene Review</Button.Root>
  </header>
  {#if !documentValid || denied}
    <p role="status">This brief is not available in this session.</p>
  {:else if loading}
    <p role="status">Opening the brief…</p>
  {:else if head && editor}
    <p class="brief-base">Editing from revision {editor.base} · Latest revision {head.headRevision}</p>
    {#if problem}<p class="brief-problem" role="alert">{problem}</p>{/if}
    {#if notice}<p class="brief-notice" role="status">{notice}</p>{/if}
    <DocumentHost plan={document.plan} localState={document.localState} view={runtimeView}
      extensionDescriptors={descriptors} extensionImplementations={implementations}
      {stateValues} {onStateChange} {dispatch} {navigate} />
    {#if canUseReviewedBase}
      <Button.Root type="button" onclick={useReviewedBase} disabled={busy}>Use reviewed revision as base</Button.Root>
    {/if}
  {:else}
    <p role="status">Could not open the brief.</p>
    <Button.Root type="button" onclick={() => { loading = true; void readHead(true); }}>Check again</Button.Root>
  {/if}
</section>

<style>
  .scene-brief { width: min(100%, 54rem); box-sizing: border-box; margin-inline: auto; padding: 1rem; overflow: auto; overflow-wrap: anywhere; }
  .scene-brief header { display: flex; justify-content: space-between; align-items: flex-start; gap: .75rem; flex-wrap: wrap; }
  .scene-brief h2 { margin: 0; }
  .brief-base, .brief-notice { opacity: .8; }
  .brief-problem { border-inline-start: .2rem solid var(--destructive, currentColor); padding-inline-start: .6rem; }
  .scene-brief :global(.tori-brief-layout), .scene-brief :global(.tori-brief-edit), .scene-brief :global(.tori-brief-history) { display: grid; justify-items: start; gap: .65rem; }
  .scene-brief :global(.tori-brief-edit) { width: 100%; }
  .scene-brief :global(.tori-brief-edit textarea) { width: 100%; box-sizing: border-box; }
  .scene-brief :global(.tori-brief-history) { width: 100%; border-block-start: 1px solid var(--border, currentColor); padding-block-start: .65rem; margin-block: .65rem; }
  .scene-brief :global(.tori-brief-revision) { white-space: pre-wrap; overflow-wrap: anywhere; margin: 0; }
</style>
