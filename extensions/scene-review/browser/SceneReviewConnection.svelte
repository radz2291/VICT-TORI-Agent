<script lang="ts">
  import { onMount, tick } from 'svelte';
  import type {WorkspaceExtensionSurface} from '../../../src/extensions/ui-contract.ts';
  import { Button } from '@victframework/ui-svelte/catalog/button';
  import SceneReview from './SceneReview.svelte';
  import SceneBriefPanel from './SceneBriefPanel.svelte';
  import { createSceneReviewHttpPort } from './scene-review-http-port';
  import { sceneReviewArtifactActions, type SceneReviewBundle, type SceneReviewPort } from './scene-review-port';

  let { surface, sessionId, initialArtifactId }: {surface:WorkspaceExtensionSurface;sessionId:string;initialArtifactId?:string}=$props();
  let bundle = $state.raw<SceneReviewBundle>();
  let loading = $state(true);
  let issue = $state(false);
  let generation = 0;
  const alive = new AbortController();
  let dispatching = $state(false);
  let openArtifactId = $state<string>();
  let dismissedInitialBrief = $state(false);
  let reviewArea = $state<HTMLElement>();
  let artifact = $derived(bundle?.artifactDocument ? bundle.projection.artifact : undefined);
  let showingArtifact = $derived(!!artifact && artifact.id === (openArtifactId ?? (!dismissedInitialBrief ? initialArtifactId : undefined)));
  async function closeArtifact() {
    dismissedInitialBrief = true;
    openArtifactId = undefined;
    await tick();
    reviewArea?.querySelector<HTMLElement>('h2')?.focus();
  }
  let draftPolling = $derived(!dispatching && !!bundle?.projection.draft &&
    ['admitting', 'running', 'stopping', 'settling'].includes(bundle.projection.draft.status));

  $effect(() => {
    if (!draftPolling) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      timer = setTimeout(async () => {
        if (stopped || alive.signal.aborted || !draftPolling) return;
        await refresh();
        if (!stopped && !alive.signal.aborted && draftPolling) schedule();
      }, 800);
    };
    schedule();
    return () => { stopped = true; if (timer !== undefined) clearTimeout(timer); };
  });

  async function refresh() {
    const selectedSession = sessionId;
    const requested = ++generation;
    try {
      const next = await createSceneReviewHttpPort(selectedSession,surface).read(alive.signal);
      if (alive.signal.aborted || requested !== generation || sessionId !== selectedSession) return;
      bundle = next;
      issue = !next;
    } catch {
      if (alive.signal.aborted || requested !== generation || sessionId !== selectedSession) return;
      bundle = undefined;
      issue = true;
    } finally {
      if (!alive.signal.aborted && requested === generation && sessionId === selectedSession) loading = false;
    }
  }

  onMount(() => {
    void refresh();
    return () => alive.abort();
  });

  const port: SceneReviewPort = {
    async dispatch(intent) {
      const selected = bundle;
      if (!selected || selected.projection.sessionId !== sessionId || alive.signal.aborted) {
        return { ok: false, code: 'SCENE_REVIEW_UNAVAILABLE' };
      }
      const artifactAction = intent.actionId === sceneReviewArtifactActions.save || intent.actionId === sceneReviewArtifactActions.observe;
      if (artifactAction && (!showingArtifact || intent.input.artifactId !== artifact?.id || !selected.artifactDocument)) {
        return { ok: false, code: 'SCENE_REVIEW_UNAVAILABLE' };
      }
      const release = artifactAction ? selected.artifactDocument!.release : selected.release;
      dispatching = true;
      try {
        return await createSceneReviewHttpPort(sessionId,surface).dispatch(release, intent, alive.signal);
      } finally {
        // Refresh observations even after a refusal or uncertain transport.
        // No action is retried here, and a read failure doesn't rewrite the
        // actual result of an accepted POST.
        if (!alive.signal.aborted) await refresh();
        dispatching = false;
      }
    },
  };
</script>

{#if bundle}
  {#if showingArtifact && artifact && bundle.artifactDocument}
    {#key artifact.id + ':' + bundle.artifactDocument.release.uiSourceDigest}
      <SceneBriefPanel {sessionId} {surface} artifactId={artifact.id} document={bundle.artifactDocument} {port} close={closeArtifact} />
    {/key}
  {:else}
    <div class="review-area" bind:this={reviewArea}>
      <SceneReview {sessionId} release={bundle.release} document={bundle.document} projection={bundle.projection} {port} />
      {#if artifact}
        <div class="brief-entry">
          <Button.Root type="button" onclick={() => { openArtifactId = artifact?.id; }}>Open revision brief</Button.Root>
        </div>
      {/if}
    </div>
  {/if}
{:else}
  <section class="connection" aria-label="Scene Review connection">
    {#if loading}
      <p role="status">Opening Scene Review…</p>
    {:else if issue}
      <p role="status">Scene Review is unavailable in this session.</p>
      <Button.Root type="button" onclick={() => { loading = true; void refresh(); }}>Check again</Button.Root>
    {/if}
  </section>
{/if}

<style>
  .review-area { overflow: auto; }
  .brief-entry { width: min(100%, 48rem); margin-inline: auto; padding: 0 1rem 1rem; box-sizing: border-box; }
  .connection { width: min(100%, 48rem); box-sizing: border-box; margin-inline: auto; padding: 1rem; }
</style>
