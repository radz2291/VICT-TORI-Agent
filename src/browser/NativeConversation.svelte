<script lang="ts">
  import { DocumentHost } from '@victframework/ui-svelte';
  import { aiAuthoringDescriptors, aiAuthoringImplementations } from '@victframework/ui-ai-svelte/authoring';
  import type { UiLocalStateDecl, UiRenderPlan } from '@victframework/ui';

  interface Release {
    readonly applicationVersion: string;
    readonly selectionOccurrence: string;
    readonly conversationSourceDigest: string;
  }

  interface Projection {
    readonly release: Release;
    readonly sessionId: string;
    readonly revision: number;
    readonly activeRunId: string | null;
    /** Public transcript projection supplied by the authorized host, not provider events. */
    readonly transcriptData: string;
    readonly canSend: boolean;
    readonly canStop: boolean;
  }

  type Intent =
    | { readonly actionId: 'tori.conversation.send'; readonly text: string }
    | { readonly actionId: 'tori.conversation.stop'; readonly runId: string };

  /** The server must revalidate selection, authority, thread and run atomically. */
  type Dispatch = (request: Intent & {
    readonly release: Release;
    readonly sessionId: string;
    readonly projectionRevision: number;
  }) => Promise<{ readonly ok: boolean }>;

  interface Props {
    /** Trusted server-selected installed application identity. */
    readonly release?: Release;
    readonly document?: {
      readonly release: Release;
      readonly plan: UiRenderPlan;
      readonly localState: Readonly<Record<string, UiLocalStateDecl>>;
    };
    readonly projection?: Projection;
    readonly hostDispatch?: Dispatch;
  }

  let { release, document, projection, hostDispatch }: Props = $props();

  const exact = new Set(['vict.ai.transcript@1', 'vict.ai.prompt-input@3']);
  const descriptors = aiAuthoringDescriptors.filter(({ id, revision }) => exact.has(id + '@' + revision));
  const implementations = aiAuthoringImplementations.filter(({ extensionId, revision }) => exact.has(extensionId + '@' + revision));
  const sameRelease = (left: Release, right: Release) =>
    left.applicationVersion === right.applicationVersion &&
    left.selectionOccurrence === right.selectionOccurrence &&
    left.conversationSourceDigest === right.conversationSourceDigest;

  let selected = $derived.by(() => {
    if (!release?.applicationVersion || !release.selectionOccurrence || !release.conversationSourceDigest ||
        !document || !projection || !sameRelease(release, document.release) || !sameRelease(release, projection.release) ||
        document.plan.documentId !== 'tori.conversation' || document.plan.revision !== '1' ||
        document.plan.sourceDigest !== release.conversationSourceDigest ||
        document.plan.diagnostics.some(({ severity }) => severity === 'error') ||
        document.plan.extensions.length !== exact.size ||
        new Set(document.plan.extensions.map(({ extensionId, revision }) => extensionId + '@' + revision)).size !== exact.size ||
        document.plan.extensions.some(({ extensionId, revision }) => !exact.has(extensionId + '@' + revision))) return undefined;
    return { document, projection };
  });

  const denied = { ok: false, code: 'CONVERSATION_ACTION_UNAVAILABLE' };
  let scopeKey = $derived(JSON.stringify([release?.applicationVersion, release?.selectionOccurrence, projection?.sessionId]));
  // Scope pending state to this Conversation occurrence. A response from an old
  // scope cannot unlock the current composer.
  let pendingScope = $state<string>();
  let stateValues = $derived({
    transcriptData: selected?.projection.transcriptData ?? '{"version":1,"messages":[]}',
    running: typeof selected?.projection.activeRunId === 'string' && selected.projection.activeRunId.length > 0,
    sendEnabled: !!(hostDispatch && selected?.projection.sessionId && !selected.projection.activeRunId &&
      selected.projection.canSend && pendingScope !== scopeKey),
    stopEnabled: !!(hostDispatch && selected?.projection.sessionId && selected.projection.activeRunId &&
      selected.projection.canStop && pendingScope !== scopeKey),
  });

  async function dispatch(actionId: string, input?: unknown) {
    const host = hostDispatch;
    const snapshot = selected?.projection;
    const occurrence = scopeKey;
    if (!host || !snapshot?.sessionId || pendingScope === occurrence) return denied;
    let intent: Intent;
    if (actionId === 'tori.conversation.send' && stateValues.sendEnabled &&
        input && typeof input === 'object' && Object.keys(input).length === 1 &&
        'text' in input && typeof input.text === 'string' && input.text.trim().length > 0) {
      intent = { actionId, text: input.text };
    } else if (actionId === 'tori.conversation.stop' && stateValues.stopEnabled && snapshot.activeRunId &&
        (input === undefined || (input !== null && typeof input === 'object' && Object.keys(input).length === 0))) {
      intent = { actionId, runId: snapshot.activeRunId };
    } else return denied;
    pendingScope = occurrence;
    try {
      const result = await host({ ...intent, release: snapshot.release, sessionId: snapshot.sessionId, projectionRevision: snapshot.revision });
      return { ok: result?.ok === true };
    } catch {
      return denied;
    } finally {
      if (pendingScope === occurrence) pendingScope = undefined;
    }
  }

  function noNavigation() {
    // This leaf declares no navigation authority.
  }
</script>

{#if selected}
  {#key scopeKey}
    <DocumentHost
      plan={selected.document.plan}
      localState={selected.document.localState}
      {stateValues}
      extensionDescriptors={descriptors}
      extensionImplementations={implementations}
      {dispatch}
      navigate={noNavigation}
      as="section"
      ariaLabel="Conversation"
    />
  {/key}
{:else}
  <p role="status">Conversation is unavailable for the current release.</p>
{/if}
