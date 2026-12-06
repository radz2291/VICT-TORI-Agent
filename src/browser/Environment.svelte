<script lang="ts">
  import { onMount } from 'svelte';
  import { ControlScope } from '@victframework/ui-svelte';
  import { Button } from '@victframework/ui-svelte/catalog/button';
  import type { InstructionsDraft, InstructionsPort } from './instructions-port';

  let { port }: { port: InstructionsPort } = $props();
  let saved = $state.raw<InstructionsDraft>();
  let draft = $state('');
  let busy = $state(false);
  let conflict = $state(false);
  let notice = $state('');
  let error = $state('');
  let mounted = true;
  let dirty = $derived(saved !== undefined && saved.instructions !== draft);

  onMount(() => {
    mounted = true;
    void reload();
    return () => { mounted = false; };
  });

  async function reload() {
    if (busy) return;
    busy = true;
    notice = '';
    error = '';
    try {
      const next = await port.read();
      if (!mounted) return;
      saved = next;
      draft = next.instructions;
      conflict = false;
    } catch {
      if (mounted) error = 'Could not load the saved draft. Try again.';
    } finally {
      if (mounted) busy = false;
    }
  }

  async function save(event: SubmitEvent) {
    event.preventDefault();
    if (!saved || busy || conflict || !dirty) return;
    busy = true;
    notice = '';
    error = '';
    try {
      const result = await port.save({ revision: saved.revision, instructions: draft });
      if (!mounted) return;
      if (result.state === 'conflict') {
        conflict = true;
        error = 'The saved draft changed elsewhere. Your edits are still here. Copy them before loading the saved draft.';
      } else {
        saved = result.draft;
        draft = result.draft.instructions;
        notice = 'Draft saved.';
      }
    } catch {
      if (mounted) error = 'Could not save the draft. Your edits are still here.';
    } finally {
      if (mounted) busy = false;
    }
  }
</script>

<ControlScope>
  <section class="settings" aria-labelledby="environment-title">
    <h2 id="environment-title">Environment</h2>
    <p id="draft-scope">Instructions are saved locally as a draft. They aren’t applied to a live model yet.</p>
    {#if saved}
      <form onsubmit={save}>
        <label for="agent-instructions">Tori instructions</label>
        <textarea id="agent-instructions" aria-describedby="draft-scope" bind:value={draft} maxlength={32768} rows="9" readonly={busy}></textarea>
        <div class="actions">
          <Button.Root type="submit" disabled={busy || conflict || !dirty}>{busy && !conflict ? 'Saving…' : 'Save draft'}</Button.Root>
          {#if conflict}
            <Button.Root type="button" onclick={reload} disabled={busy}>Discard edits and load saved draft</Button.Root>
          {/if}
        </div>
      </form>
    {:else if busy}
      <p role="status">Loading instructions…</p>
    {:else}
      <Button.Root type="button" onclick={reload}>Try again</Button.Root>
    {/if}
    {#if error}<p role="alert">{error}</p>{/if}
    {#if notice}<p role="status">{notice}</p>{/if}
  </section>
</ControlScope>

<style>
  .settings{max-width:42rem;padding-block:1.25rem}
  h2{margin:0;font-size:1.35rem}
  #draft-scope{color:#4b5753;margin:.45rem 0 1.3rem}
  form{display:grid;gap:.65rem}
  label{font-weight:600}
  textarea{box-sizing:border-box;width:100%;min-height:9rem;resize:vertical;padding:.8rem;border:1px solid #727973;border-radius:.45rem;background:#fff;color:#212526;font:inherit}
  textarea:focus-visible{outline:2px solid #37584d;outline-offset:2px}
  .actions{display:flex;flex-wrap:wrap;gap:.5rem}
  [role="alert"]{color:#8a250c}
</style>
