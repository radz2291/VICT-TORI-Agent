<script lang="ts">
  import { untrack } from 'svelte';
  import type { DraftFileAttachment, FileAttachmentChoice } from './port';
  import { Button } from '@victframework/ui-svelte/catalog/button';
  import {
    ConversationFilesError, conversationFileDownloadUrl, decodeUtf8File,
    type ConversationFilesPort, type TextFileMetadata, type ScopedFileSearchHit,
  } from './conversation-files-port';

  let { port, sessionId, active, attachmentChoice, selectedFiles = [], attachmentBlocked,
    onToggleAttachment }: {
    port: ConversationFilesPort; sessionId: string; active: boolean;
    attachmentChoice?:FileAttachmentChoice; selectedFiles?:readonly DraftFileAttachment[];
    attachmentBlocked?:boolean;
    onToggleAttachment?:(file:TextFileMetadata,selected:boolean,choice:FileAttachmentChoice)=>void;
  } = $props();
  type Lane = { source: ConversationFilesPort; id: string; abort: AbortController };
  let lane = $state.raw<Lane>();
  let files = $state.raw<readonly TextFileMetadata[]>();
  let editFile = $state.raw<TextFileMetadata>();
  let removeFile = $state.raw<TextFileMetadata>();
  let draft = $state('');
  let query = $state('');
  let hitList = $state.raw<readonly ScopedFileSearchHit[]>();
  let searchError = $state('');
  let original = $state('');
  let pending = $state('');
  let message = $state('');
  let error = $state('');
  let stale = $state(false);
  const headingId = $props.id();
  const belongs = (file:TextFileMetadata)=>selectedFiles.some(ref=>ref.fileId===file.fileId&&ref.revision===file.revision);
  const canPick = $derived(attachmentChoice?.sessionId===sessionId && !attachmentBlocked && !!onToggleAttachment);
  const current = (run: Lane) =>
    lane === run && port === run.source && sessionId === run.id && active && !run.abort.signal.aborted;

  $effect(() => {
    const next = active && sessionId ? { source: port, id: sessionId, abort: new AbortController() } : undefined;
    untrack(() => {
      lane = next; files = undefined; editFile = undefined; removeFile = undefined;
      draft = ''; original = ''; pending = ''; message = ''; error = ''; stale = false;
      query = ''; hitList = undefined; searchError = '';
      if (next) void refresh();
    });
    return () => next?.abort.abort();
  });

  function failure(cause: unknown, action: string) {
    const kind = cause instanceof ConversationFilesError ? cause.kind : undefined;
    if (kind === 'conflict') {
      stale = true;
      return 'This file changed elsewhere. If you made edits, copy them before refreshing and opening the latest revision.';
    }
    if (kind === 'invalid-text') return 'Choose a plain UTF-8 .txt, .md or .csv file.';
    if (kind === 'too-large') return 'This file exceeds the workspace upload limit.';
    if (kind === 'disconnected') return 'Your session disconnected. Reconnect to continue.';
    return `Could not ${action}.`;
  }

  async function perform(label: string, action: string, work: (run: Lane) => Promise<void>) {
    const run = lane;
    if (!run || !current(run) || pending) return;
    pending = label; message = ''; error = ''; hitList = undefined; searchError = '';
    try { await work(run); }
    catch (cause) { if (current(run)) error = failure(cause, action); }
    finally { if (current(run)) pending = ''; }
  }
  function searchFiles(event: SubmitEvent) {
    event.preventDefault();
    const term=query.trim();
    if(!term||!port.search||stale)return;
    return perform('Searching files…','search current files',async run=>{
      try{
        const result=await run.source.search?.(run.id,term,run.abort.signal);
        if(current(run)&&query.trim()===term)hitList=result;
      }catch(cause){
        if(!current(run))return;
        const kind=cause instanceof ConversationFilesError?cause.kind:undefined;
        searchError=kind==='too-large'?'Search is too broad for the local file budget. No partial results were returned.'
          :kind==='conflict'?'The file list changed during search. Refresh files and try again.'
          :'Could not search current files. Check the search term and try again.';
      }
    });
  }
  function refresh() {
    return perform('Loading files…', 'load conversation files', async run => {
      try {
        const next = await run.source.list(run.id, run.abort.signal);
        if (!current(run)) return;
        files = next; editFile = undefined; removeFile = undefined;
        draft = ''; original = ''; stale = false;
      } catch (cause) {
        if (current(run)) { files = undefined; stale = true; }
        throw cause;
      }
    });
  }
  async function upload(event: Event) {
    const picker = event.currentTarget as HTMLInputElement;
    const file = picker.files?.[0];
    picker.value = '';
    if (!file || stale) return;
    await perform('Uploading file…', 'confirm the upload; refresh before retrying', async run => {
      if (!/\.(txt|md|csv)$/iu.test(file.name)) throw new ConversationFilesError('invalid-text');
      const text = decodeUtf8File(await file.arrayBuffer());
      if (!current(run)) return;
      let created: TextFileMetadata;
      try { created = await run.source.upload(run.id, file.name, text, run.abort.signal); }
      catch (cause) {
        if (current(run) && !(cause instanceof ConversationFilesError &&
          (cause.kind === 'invalid-text' || cause.kind === 'too-large'))) stale = true;
        throw cause;
      }
      if (!current(run)) return;
      files = [...(files ?? []).filter(row => row.fileId !== created.fileId), created];
      message = `${created.name} uploaded.`;
    });
  }
  function openEdit(file: TextFileMetadata) {
    if (stale) return;
    return perform('Opening file…', 'open this revision for editing', async run => {
      const text = await run.source.readText(run.id, file, run.abort.signal);
      if (!current(run)) return;
      editFile = file; removeFile = undefined;
      // Browsers normalize line endings in a textarea. Keep identical drafts unsaved.
      draft = text.replace(/\r\n?/gu, '\n'); original = draft;
    });
  }
  function saveEdit() {
    const file = editFile, submitted = draft;
    if (!file || stale || submitted === original) return;
    return perform('Saving revision…', 'confirm the change; refresh before retrying', async run => {
      let edited: TextFileMetadata;
      try { edited = await run.source.edit(run.id, file, submitted, run.abort.signal); }
      catch (cause) {
        if (current(run) && !(cause instanceof ConversationFilesError &&
          (cause.kind === 'invalid-text' || cause.kind === 'too-large'))) stale = true;
        throw cause;
      }
      if (!current(run)) return;
      files = files?.map(row => row.fileId === edited.fileId ? edited : row);
      editFile = undefined; draft = ''; original = '';
      message = `${edited.name} saved as a new revision.`;
    });
  }
  function confirmRemove() {
    const file = removeFile;
    if (!file || stale) return;
    return perform('Removing file…', 'confirm removal; refresh before retrying', async run => {
      try { await run.source.remove(run.id, file, run.abort.signal); }
      catch (cause) {
        if (current(run)) stale = true;
        throw cause;
      }
      if (!current(run)) return;
      files = files?.filter(row => row.fileId !== file.fileId);
      removeFile = undefined;
      message = `${file.name} removed from the current file list.`;
    });
  }
</script>

{#if lane && current(lane)}
  <section aria-labelledby={headingId} aria-busy={!!pending}>
    <div class="heading">
      <div>
        <h2 id={headingId}>Files</h2>
        <p>Text files in this conversation. Uploading does not send a file to the model.</p>
        {#if canPick && attachmentChoice}
          <p>Select a file for your next reply. Sending it shares that revision with {attachmentChoice.label}, without tools, Thinking or working memory.</p>
        {:else if attachmentBlocked}
          <p>Clear the one-message model override or local-note selection before attaching a file.</p>
        {:else if onToggleAttachment}
          <p>Sending files is unavailable for the current selection. You can still manage and download them here.</p>
        {/if}
      </div>
      <Button.Root type="button" variant="outline" disabled={!!pending} onclick={refresh}>Refresh files</Button.Root>
    </div>
    {#if pending}<p role="status">{pending}</p>{/if}
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    {#if message}<p role="status">{message}</p>{/if}
    {#if files}
      {#if port.search && files.length}
        <form class="file-search" onsubmit={searchFiles}>
          <label><span>Search current file contents</span>
            <input type="search" bind:value={query} autocomplete="off" disabled={!!pending || stale}
              oninput={()=>{hitList=undefined;searchError='';}} />
          </label>
          <Button.Root type="submit" variant="outline" disabled={!!pending || stale || !query.trim()}>Search files</Button.Root>
        </form>
        {#if searchError}<p class="error" role="alert">{searchError}</p>{/if}
        {#if hitList}
          <div class="box" aria-label="File search results">
            {#if hitList.length===0}<p role="status">No current files match this search.</p>
            {:else}
              <p role="status">{hitList.length} matching {hitList.length===1?'file':'files'}</p>
              <ul>
                {#each hitList as hit (hit.fileId)}
                  <li>
                    <div><strong>{hit.name}</strong>
                      {#if hit.excerpt}<p><small>Line {hit.line}</small> {hit.excerpt}</p>{/if}
                    </div>
                    <a href={conversationFileDownloadUrl(sessionId,hit)} aria-label={'Download matched revision of '+hit.name}>Download</a>
                  </li>
                {/each}
              </ul>
            {/if}
          </div>
        {/if}
      {/if}
      <label>
        <span>Upload a UTF-8 .txt, .md or .csv file</span>
        <input type="file" accept=".txt,.md,.csv" disabled={!!pending || stale || !!editFile || !!removeFile} onchange={upload} />
      </label>
      {#if files.length === 0}<p>No files in this conversation.</p>{/if}
      <ul>
        {#each files as file (file.fileId)}
          <li>
            <div><strong>{file.name}</strong> <small>{file.bytes} bytes</small></div>
            <div class="actions">
              {#if canPick && attachmentChoice}
                <label class="pick"><input type="checkbox" checked={belongs(file)} disabled={!!pending || stale}
                  onchange={event=>{if(attachmentChoice)onToggleAttachment?.(file,event.currentTarget.checked,attachmentChoice);}} />
                  <span>Attach {file.name} to next reply</span>
                </label>
              {/if}
              {#if !stale && !pending}
                <a href={conversationFileDownloadUrl(sessionId, file)} aria-label={'Download '+file.name}>Download</a>
              {/if}
              <Button.Root type="button" variant="outline" aria-label={'Edit '+file.name}
                disabled={!!pending || stale || !!editFile || !!removeFile} onclick={() => openEdit(file)}>Edit</Button.Root>
              <Button.Root type="button" variant="outline" aria-label={'Remove '+file.name}
                disabled={!!pending || stale || !!editFile || !!removeFile} onclick={() => { removeFile = file; }}>Remove</Button.Root>
            </div>
          </li>
        {/each}
      </ul>
    {/if}
    {#if editFile}
      <div class="box">
        <label>
          <span>Edit {editFile.name}</span>
          <textarea rows="8" bind:value={draft} disabled={!!pending}></textarea>
        </label>
        <div class="actions">
          <Button.Root type="button" disabled={!!pending || stale || draft === original} onclick={saveEdit}>Save revision</Button.Root>
          <Button.Root type="button" variant="outline" disabled={!!pending}
            onclick={() => { editFile = undefined; draft = ''; original = ''; }}>Cancel edit</Button.Root>
        </div>
      </div>
    {/if}
    {#if removeFile}
      <div class="box">
        <p>Remove <strong>{removeFile.name}</strong> from this conversation’s file list? This does not permanently erase its earlier revisions.</p>
        <div class="actions">
          <Button.Root type="button" disabled={!!pending || stale} onclick={confirmRemove}>Confirm removal</Button.Root>
          <Button.Root type="button" variant="outline" disabled={!!pending}
            onclick={() => { removeFile = undefined; }}>Cancel removal</Button.Root>
        </div>
      </div>
    {/if}
  </section>
{/if}

<style>
  .file-search{display:flex;flex-wrap:wrap;align-items:end;gap:.5rem}
  .file-search label{flex:1;min-width:min(100%,12rem)}
  input[type="search"]{width:100%;min-width:0;color:var(--tori-ink);background:var(--tori-surface);
    border:1px solid var(--tori-field-border);border-radius:var(--tori-radius);padding:.45rem;font:inherit}
  section, label, .box { display: grid; gap: .6rem; min-width: 0; }
  .heading, .actions, li { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; }
  .heading, li { justify-content: space-between; }
  h2, p { margin: 0; }
  h2 { font-size: 1rem; }
  p, label, small { color: var(--tori-muted-ink); font-size: .82rem; }
  ul { display: grid; gap: .45rem; list-style: none; margin: 0; padding: 0; }
  ul:empty { display: none; }
  li, .box { border: 1px solid var(--tori-border); border-radius: var(--tori-radius); padding: .6rem; }
  strong { overflow-wrap: anywhere; color: var(--tori-ink); }
  a { color: var(--tori-ink); text-decoration: underline; }
  input { max-width: 100%; }
  textarea { min-width: 0; max-width: 100%; resize: vertical; color: var(--tori-ink); background: var(--tori-surface);
    border: 1px solid var(--tori-field-border); border-radius: var(--tori-radius); padding: .55rem; font: inherit; }
  .pick { display: flex; align-items: center; gap: .3rem; }
  .error { color: var(--tori-danger-ink); }
</style>
