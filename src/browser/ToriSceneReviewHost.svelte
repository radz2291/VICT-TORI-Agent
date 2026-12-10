<script lang="ts">
  import Workspace from './Workspace.svelte';
  import SceneReviewConnection from './SceneReviewConnection.svelte';
  import type { WorkspacePort } from './port';
  let { port }: { port: WorkspacePort } = $props();
</script>

{#snippet sceneReview(sessionId: string)}
  {#key sessionId}
    <SceneReviewConnection {sessionId} />
  {/key}
{/snippet}

<Workspace {port} {sceneReview} />
