<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import { b1CatalogDescriptors, b1CatalogImplementations, DocumentHost } from '@victframework/ui-svelte';
  import type { UiLocalStateDecl, UiRenderPlan, UiValue } from '@victframework/ui';
  import {
    sceneReviewActions,
    type SceneReviewActionResult, type SceneReviewIntent,
    type SceneReviewPort, type SceneReviewProjection,
  } from './scene-review-port';

  interface ReleaseIdentity {
    readonly applicationVersion: string;
    readonly selectionOccurrence: string;
    readonly uiSourceDigest: string;
  }
  interface SelectedDocument {
    readonly release: ReleaseIdentity;
    readonly plan: UiRenderPlan;
    readonly localState: Readonly<Record<string, UiLocalStateDecl>>;
  }
  interface Props {
    readonly sessionId: string;
    readonly release?: ReleaseIdentity;
    readonly document?: SelectedDocument;
    readonly projection?: SceneReviewProjection;
    readonly port?: SceneReviewPort;
  }

  let { sessionId, release, document, projection, port }: Props = $props();
  const allowed = new Set(['vict.catalog.button@1', 'vict.catalog.radio-group@1']);
  const descriptors = b1CatalogDescriptors.filter(({ id, revision }) => allowed.has(id + '@' + revision));
  const implementations = b1CatalogImplementations.filter(({ extensionId, revision }) => allowed.has(extensionId + '@' + revision));
  const sameRelease = (a: ReleaseIdentity, b: ReleaseIdentity) =>
    a.applicationVersion === b.applicationVersion && a.selectionOccurrence === b.selectionOccurrence &&
    a.uiSourceDigest === b.uiSourceDigest;
  const rejected = { ok: false, code: 'SCENE_REVIEW_UNAVAILABLE' } as const;

  let selected = $derived.by(() => {
    const plan = document?.plan;
    if (!release?.applicationVersion || !release.selectionOccurrence || !release.uiSourceDigest || !document ||
        !sameRelease(release, document.release) || !plan || plan.schema !== 'vict.ui-render-plan@1' ||
        plan.documentId !== 'tori.scene-review.run' || plan.revision !== '2' ||
        plan.sourceDigest !== release.uiSourceDigest || !Array.isArray(plan.extensions) ||
        !Array.isArray(plan.diagnostics) || plan.diagnostics.some(item => item.severity === 'error') ||
        plan.extensions.some(item => !allowed.has(item.extensionId + '@' + item.revision)) ||
        ![...allowed].every(key => plan.extensions.some(item => item.extensionId + '@' + item.revision === key)) ||
        projection?.sessionId !== sessionId || !port) return undefined;
    return { document, projection, port };
  });

  let scope = $derived(JSON.stringify([sessionId, release?.selectionOccurrence, release?.uiSourceDigest]));
  let question = $derived(selected?.projection.run?.state === 'waiting' ? selected.projection.question : undefined);
  let draft = $derived(!question ? selected?.projection.draft : undefined);
  let mayDraft = $derived(draft?.canStart === true && draft.status !== 'settling' && (draft.status !== 'admitting' || !!draft.requestId));
  let mayStopDraft = $derived(draft?.canStop === true && draft.status === 'running' && !!draft.turnId);
  let questionKey = $derived(question ? JSON.stringify([scope, question.id, question.revision]) : undefined);
  let choice = $state<{ key: string; id: string }>();
  let selectedOptionId = $derived(choice?.key && choice.key === questionKey ? choice.id : '');
  let noteDraft = $state({ scope: '', text: '' });
  let busy = $state<string>();
  let issue = $state<{scope: string; text: string}>();
  let panel = $state<HTMLElement>();
  let panelHeading = $state<HTMLHeadingElement>();
  let destroyed = false;
  onDestroy(() => { destroyed = true; });

  // Retrying a request whose delivery was uncertain reuses its key. Exact retries
  // have the same intent; a new input or admitted scope receives a new key.
  let lastAttempt: { key: string; requestId: string } | undefined;
  function requestId(key: string): string {
    if (lastAttempt?.key === key) return lastAttempt.requestId;
    lastAttempt = { key, requestId: crypto.randomUUID() };
    return lastAttempt.requestId;
  }
  const runLabels = {
    waiting: 'Waiting for your answer.',
    completed: 'Review complete.',
    cancelled: 'Review stopped.',
    failed: 'Review could not finish.',
    expired: 'The question expired. Start a new review to try again.',
    unavailable: 'This review is unavailable.',
    running: 'Review in progress.',
  } as const;
  const draftLabels = {
    ready: 'Ready to draft the brief from your answer.',
    admitting: 'Confirming the draft start.',
    running: 'Drafting the brief.',
    stopping: 'Stopping the draft.',
    settling: 'Saving the brief…',
    completed: 'Draft complete.',
    cancelled: 'Draft stopped.',
    failed: 'The draft could not finish.',
    interrupted: 'The draft was interrupted.',
    unavailable: 'Drafting is unavailable for this review.',
  } as const;
  let runtimeView = $derived({
    runStatus: selected?.projection.run ? runLabels[selected.projection.run.state] : 'No review started.',
    questionTitle: question?.title ?? '',
    questionId: question?.id ?? '',
    questionRevision: question?.revision ?? 0,
    draftOriginRunId: draft?.originRunId ?? '',
    draftTurnId: draft?.turnId ?? '',
    draftStatus: draft ? draftLabels[draft.status] : '',
    draftStartLabel: draft?.status === 'admitting' ? 'Check draft start' : 'Draft brief',
    questionOptions: question?.options.map(({ id, label }) => ({ value: id, label })) ?? [],
  });
  let stateValues = $derived({
    note: noteDraft.scope === scope ? noteDraft.text : selected?.projection.submittedNote ?? '',
    optionId: selectedOptionId,
    startVisible: selected?.projection.canStart === true,
    startDisabled: busy === scope,
    questionVisible: !!question,
    choiceDisabled: !question || busy === scope,
    answerDisabled: !selectedOptionId || busy === scope,
    draftVisible: !!draft,
    draftStartVisible: mayDraft,
    draftStopVisible: mayStopDraft,
    draftActionsDisabled: busy === scope,
  });

  let lastFocusedQuestion: string | undefined;
  $effect(() => {
    const key = questionKey;
    if (!key || key === lastFocusedQuestion || busy === scope) return;
    // The DOM isn't changed by responsive layout. At either width the same
    // occurrence owns focus and the same request/revision owns the answer.
    void tick().then(() => {
      if (destroyed || questionKey !== key || busy === scope) return;
      const radio = panel?.querySelector<HTMLElement>('[role="radio"]');
      if (!radio) return;
      radio.focus();
      if (radio.ownerDocument.activeElement === radio) lastFocusedQuestion = key;
    });
  });

  function onStateChange(key: string, value: UiValue) {
    if (typeof value !== 'string') return;
    if (key === 'note') noteDraft = { scope, text: value };
    if (key === 'optionId' && questionKey && question?.options.some(item => item.id === value)) {
      choice = { key: questionKey, id: value };
    }
  }
  const navigate = () => { /* No navigation authority is declared by this document. */ };

  async function dispatch(actionId: string, input?: unknown): Promise<SceneReviewActionResult> {
    const snapshot = selected;
    const actionScope = scope;
    if (!snapshot || busy === actionScope) return rejected;
    const { projection } = snapshot;
    let intent: SceneReviewIntent;
    const values = typeof input === 'object' && input !== null ? input as Record<string, unknown> : {};
    if (actionId === sceneReviewActions.start && projection.canStart &&
        typeof values.note === 'string' && values.note.trim().length > 0) {
      intent = { actionId, input: {
        sessionId, note: values.note, requestId: requestId(JSON.stringify([scope, actionId, projection.run?.id, values.note])),
      } };
    } else if (actionId === sceneReviewActions.answer && question && projection.run?.state === 'waiting' &&
        values.questionId === question.id && values.questionRevision === question.revision &&
        typeof values.optionId === 'string' && question.options.some(item => item.id === values.optionId)) {
      intent = { actionId, input: {
        sessionId, questionId: question.id, questionRevision: question.revision, optionId: values.optionId,
        requestId: requestId(JSON.stringify([scope, actionId, question.id, question.revision, values.optionId])),
      } };
    } else if (actionId === sceneReviewActions.draftStart && draft && mayDraft &&
        values.originRunId === draft.originRunId) {
      const key = JSON.stringify([scope, actionId, draft.originRunId, draft.status, draft.turnId]);
      intent = { actionId, input: {
        sessionId, originRunId: draft.originRunId,
        requestId: draft.status === 'admitting' && draft.requestId ? draft.requestId : requestId(key),
      } };
    } else if (actionId === sceneReviewActions.draftStop && draft && mayStopDraft &&
        draft.turnId && values.originRunId === draft.originRunId && values.turnId === draft.turnId) {
      intent = { actionId, input: {
        sessionId, originRunId: draft.originRunId, turnId: draft.turnId,
        requestId: requestId(JSON.stringify([scope, actionId, draft.originRunId, draft.turnId])),
      } };
    } else {
      issue = { scope, text: actionId === sceneReviewActions.start && projection.canStart
        ? 'Enter a scene note to start.' : 'That action is no longer available. Check the current review.' };
      return rejected;
    }

    const submittedQuestionKey = questionKey;
    busy = actionScope;
    issue = undefined;
    try {
      const result = await snapshot.port.dispatch(intent);
      if (!destroyed && scope === actionScope) {
        if (!result.ok) {
          issue = { scope, text: 'That action was not accepted. Check the current review and try again if it is still available.' };
        } else {
          lastAttempt = undefined;
          await tick();
          if (!questionKey || questionKey === submittedQuestionKey) panelHeading?.focus();
        }
      }
      return result;
    } catch {
      if (!destroyed && scope === actionScope) {
        issue = { scope, text: 'Could not confirm that action. Check the review before retrying.' };
      }
      return { ok: false, code: 'SCENE_REVIEW_UNCONFIRMED' };
    } finally {
      if (busy === actionScope) busy = undefined;
    }
  }
</script>

<section class="scene-review" aria-labelledby="scene-review-panel-heading" bind:this={panel}>
  <h2 id="scene-review-panel-heading" tabindex="-1" bind:this={panelHeading}>Review a scene</h2>
  <p>Use a fictional scene note to review the current shot or decide on a new angle.</p>
  {#if selected}
    {#if question && selected.projection.submittedNote}
      <div class="submitted-note">
        <h3>Submitted scene note</h3>
        <p>{selected.projection.submittedNote}</p>
      </div>
    {/if}
    {#key scope}
      <DocumentHost plan={selected.document.plan} localState={selected.document.localState} view={runtimeView}
        extensionDescriptors={descriptors} extensionImplementations={implementations}
        {stateValues} {onStateChange} {dispatch} {navigate} />
    {/key}
    {#if issue?.scope === scope}<p role="alert">{issue.text}</p>{/if}
  {:else}
    <p role="status">Scene Review is unavailable in this session.</p>
  {/if}
</section>

<style>
  .scene-review { width: min(100%, 48rem); box-sizing: border-box; margin-inline: auto; padding: 1rem; overflow-wrap: anywhere; }
  .scene-review h2 { margin-top: 0; }
  .submitted-note { margin-block: 1rem; }
  .submitted-note h3 { font-size: .9rem; margin: 0 0 .35rem; }
  .submitted-note p { margin: 0; white-space: pre-wrap; }
  .scene-review :global(.tori-scene-form), .scene-review :global(.tori-scene-question) { display: grid; justify-items: start; gap: .75rem; }
  .scene-review :global(.tori-scene-draft) { margin-block-start: 1rem; padding-block-start: .5rem; border-block-start: 1px solid var(--border, currentColor); }
  .scene-review :global(.tori-scene-form textarea) { width: 100%; box-sizing: border-box; }
</style>
