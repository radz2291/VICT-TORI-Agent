<script lang="ts">
  import Workspace from './Workspace.svelte';
  import SceneReviewConnection from './SceneReviewConnection.svelte';
  import type { WorkspacePort } from './port';
  let { port }: { port: WorkspacePort } = $props();
</script>

{#snippet sceneReview(sessionId: string, initialArtifactId?: string)}
  {#key sessionId}
    <SceneReviewConnection {sessionId} {initialArtifactId} />
  {/key}
{/snippet}

<Workspace {port} {sceneReview} />
