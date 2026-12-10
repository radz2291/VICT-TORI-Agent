<script lang="ts">
  import type { Component } from 'svelte';
  import Workspace from './Workspace.svelte';
  import GenericExtensionDocument from './GenericExtensionDocument.svelte';
  import type {WorkspacePort} from './port';
  import type {WorkspaceExtensionSurface} from '../extensions/ui-contract.ts';

  type SurfaceProps={surface:WorkspaceExtensionSurface;sessionId:string;initialArtifactId?:string};
  let {port,renderers}:{port?:WorkspacePort;renderers:Readonly<Record<string,Component<SurfaceProps>>>}=$props();
</script>

{#snippet renderExtension(surface:WorkspaceExtensionSurface,sessionId:string,initialArtifactId?:string)}
  {@const View=renderers[surface.id]}
  {#if View}
    {#key JSON.stringify([surface.id,surface.activation,sessionId])}
      <View {surface} {sessionId} {initialArtifactId} />
    {/key}
  {:else}
    {#key JSON.stringify([surface.id,surface.activation,sessionId])}
      <GenericExtensionDocument {surface} />
    {/key}
  {/if}
{/snippet}

<Workspace {port} extensionSurface={renderExtension} />
