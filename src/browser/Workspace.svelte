<script lang="ts">
  import { onMount } from 'svelte';
  import { Conversation } from '@victframework/ui-ai-svelte';
  import { PromptInput, Reasoning, Tool } from '@victframework/ui-ai-svelte/patterns';
  import { ControlScope } from '@victframework/ui-svelte';
  import { Select } from '@victframework/ui-svelte/catalog/select';
  import { Button } from '@victframework/ui-svelte/catalog/button';
  import NativeConversation from './NativeConversation.svelte';
  import Environment from './Environment.svelte';
  import { acceptReasoning, type ReasoningView } from './reasoning-view';
  import type { WorkspacePort, WorkspaceView } from './port';

  let { port }: { port?: WorkspacePort } = $props();
  let view = $state.raw<WorkspaceView>();
  let error = $state('');
  let nativeConversationRequired = $state(false);
  let disconnected = $state(false);
  let draft = $state('');
  let pending = $state(false);
  let reasoning = $state.raw<ReasoningView>();
  let stoppedReasoningTurn: string|undefined;
  let pendingSend: {sessionId:string;requestId:string;text:string}|undefined;
  let showEnvironment = $state(typeof window!=='undefined'&&window.location.hash==='#environment');
  let openedEnvironment = $state(false);
  function openEnvironment() {
    openedEnvironment = true;
    showEnvironment = true;
  }
  let session = $derived(view?.sessions.find(item => item.id === view?.sessionId));
  let agent = $derived(view?.agents.find(item => item.id === view?.agentId));
  let running = $derived(view?.run?.phase === 'running');

  onMount(() => {
    if (!port) return;
    let mounted = true;
    const accept = (next: WorkspaceView) => {
      if (!mounted || disconnected || (view && next.revision <= view.revision)) return;
      if (view?.sessionId !== next.sessionId) draft = '';
      if(next.run?.id!==view?.run?.id||next.run?.phase!=='running')reasoning=undefined;
      if (next.nativeConversation !== undefined) nativeConversationRequired = true;
      view = next;
    };
    const fail = () => { if (mounted && !disconnected && !view) error = 'Could not open your private workspace.'; };
    let unsubscribe: (() => void) | undefined;
    try {
      unsubscribe = port.subscribe(accept, () => {
        disconnected = true; view = undefined; draft = ''; error = ''; reasoning=undefined; pendingSend=undefined;
      }, frame=>{
        const run=view?.run;
        if(!mounted||disconnected||run?.phase!=='running'||run.id===stoppedReasoningTurn)return;
        if(frame===null){
          if(reasoning)reasoning={turnId:run.id,unavailable:true};
          return;
        }
        reasoning=acceptReasoning(reasoning,run.id,frame);
      });
      void port.read().then(accept, fail);
    } catch { fail(); }
    return () => { mounted = false; unsubscribe?.(); };
  });
  async function request(action: () => Promise<void>, failure: string) {
    if (pending) return;
    error = '';
    pending = true;
    try { await action(); } catch { if (!disconnected) error = failure; } finally { pending = false; }
  }
  function select(kind: 'agent' | 'session', id: string) {
    const host = port;
    if (!host || !id) return;
    void request(() => kind === 'agent' ? host.selectAgent(id) : host.selectSession(id), 'Could not change the selection.');
  }
  function send(text: string) {
    const host = port;
    if (!host || !session || !agent || running) return;
    const sessionId = session.id;
    const attempt = pendingSend?.sessionId===sessionId && pendingSend.text===text
      ? pendingSend : {sessionId,requestId:crypto.randomUUID(),text};
    pendingSend = attempt;
    void request(async () => {
      await host.send(text,{sessionId,requestId:attempt.requestId});
      if(pendingSend===attempt)pendingSend=undefined;
      if (view?.sessionId === sessionId && draft.trim() === text) draft = '';
    }, 'I couldn’t confirm your message was sent. Retry to check without sending it twice.');
  }
  function stop() {
    const host = port;
    if (host && running) {
      stoppedReasoningTurn=view?.run?.id;
      reasoning=undefined;
      void request(() => host.stop(), 'Could not stop the response. Try again.');
    }
  }
</script>

<main>
  <header>
    <div><small>Private workspace</small><h1>Tori</h1>{#if view?.qualificationMode}<small class="qualification">{view.qualificationMode === 'synthetic' ? 'Synthetic qualification' : 'ChatGPT plan qualification'}</small>{/if}</div>
    {#if view}
      <ControlScope>
        <div class="selectors">
          <div class="picker"><span id="session-label">Conversation</span>
            <Select.Root type="single" value={session?.id ?? ''} onValueChange={(id) => select('session', id)} disabled={pending || !view.sessions.length}>
              <Select.Trigger aria-label="Conversation">{session?.title ?? 'Choose a conversation'}</Select.Trigger>
              <Select.Portal><Select.Content>{#each view.sessions as item (item.id)}<Select.Item value={item.id} label={item.title}>{item.title}</Select.Item>{/each}</Select.Content></Select.Portal>
            </Select.Root>
          </div>
          <div class="picker"><span id="agent-label">Agent</span>
            <Select.Root type="single" value={agent?.id ?? ''} onValueChange={(id) => select('agent', id)} disabled={pending || !view.agents.length}>
              <Select.Trigger aria-label="Agent">{agent?.title ?? 'Choose an agent'}</Select.Trigger>
              <Select.Portal><Select.Content>{#each view.agents as item (item.id)}<Select.Item value={item.id} label={item.title}>{item.title}</Select.Item>{/each}</Select.Content></Select.Portal>
            </Select.Root>
          </div>
        </div>
      </ControlScope>
    {/if}
  </header>
  {#if error}<p role="alert">{error}</p>{/if}
  {#if !port || disconnected}
    <h2>Workspace not connected</h2><p>Open Tori through its local host to access your private conversations.</p>
  {:else if view}
    {#if port.instructions || port.providerConnections || view.modelSelection}
      <ControlScope>
        <nav class="surfaces" aria-label="Workspace">
          <Button.Root type="button" aria-pressed={!showEnvironment} onclick={() => showEnvironment = false}>Conversations</Button.Root>
          <Button.Root type="button" aria-pressed={showEnvironment} onclick={openEnvironment}>Environment</Button.Root>
        </nav>
      </ControlScope>
      {#if openedEnvironment}
        <div hidden={!showEnvironment}><Environment active={showEnvironment} providerConnections={port.providerConnections} port={port.instructions} modelSelection={view.modelSelection} selectModel={port.selectModel} /></div>
      {/if}
    {/if}
    <div class="desk" class:surfaceHidden={showEnvironment}>
      <div class="thread">
        {#if nativeConversationRequired}
          {@const native = view.nativeConversation}
          {@const projection = native?.mode === 'required' &&
            native.projection?.revision === view.revision &&
            native.projection.sessionId === view.sessionId &&
            native.projection.activeRunId === (running ? view.run?.id : null)
            ? native.projection : undefined}
          <NativeConversation
            release={native?.release}
            document={native?.document}
            {projection}
            agentId={view.agentId}
            hostDispatch={port.dispatchNativeConversation}
          />
        {:else}
        <Conversation messages={view.messages} busy={running} emptyMessage={session ? 'Start with a message.' : 'Choose a conversation to begin.'}>
          {#snippet composer()}
            {#if session && agent}
              <PromptInput bind:value={draft} busy={running || pending} onSend={send} onStop={running && !pending ? stop : undefined} />
            {:else}
              <p>Select a conversation and an agent before sending.</p>
            {/if}
          {/snippet}
        </Conversation>
        {/if}
      </div>
      {#if view.run}
        <aside class="run vict-ai" aria-label="Current response details">
          <p role="status">{({ running: 'Responding', completed: 'Response complete', cancelled: 'Response stopped', failed: 'Response failed', interrupted: 'Response interrupted' })[view.run.phase]}</p>
          {#if running && reasoning?.turnId === view.run.id}
            {#if reasoning.unavailable}<p role="status">Earlier reasoning isn’t replayed after reconnecting.</p>{/if}
            {#if reasoning.segment}
              {#key reasoning.segment.id}
                <section aria-label={reasoning.segment.title}><Reasoning text={reasoning.segment.text} title={reasoning.segment.title} running={reasoning.segment.running} markdown={false} /></section>
              {/key}
              {#if reasoning.segment.interrupted}<p role="status">This reasoning was interrupted and is incomplete.</p>{/if}
            {/if}
          {/if}
          {#if view.run.activity.length}
            <section aria-label="Execution activity"><h2>Execution activity</h2><ul>{#each view.run.activity as item (item.id)}<li>{item.label}</li>{/each}</ul></section>
          {/if}
          {#if view.run.tools.length}
            <section aria-label="Tool calls"><h2>Tool calls</h2>{#each view.run.tools as item (item.id)}<Tool title={item.label + " · " + item.state} state={item.state} />{/each}</section>
          {/if}
        </aside>
      {/if}
    </div>
  {:else if !error}
    <p role="status">Opening workspace…</p>
  {/if}
</main>

<style>
  :global(body){margin:0;background:#f7f7f4;color:#212526;font-family:system-ui,sans-serif}
  main{max-width:78rem;margin:auto;padding:clamp(.8rem,3vw,2rem)}
  header{display:flex;justify-content:space-between;align-items:end;gap:1rem;border-bottom:1px solid #dadbd6;padding-bottom:1rem}
  h1{margin:.2rem 0 0;letter-spacing:-.04em;font-size:clamp(1.9rem,5vw,3rem)}
  small{color:#4b5753}.qualification{display:inline-block;padding:.25rem .5rem;background:#e7e8e1;border-radius:.3rem}
  .selectors{display:flex;gap:.75rem;flex-wrap:wrap}
  .picker{display:grid;gap:.25rem;min-width:8rem;font-size:.85rem}
  .desk{display:flex;gap:1rem;padding-top:1rem}
  .surfaceHidden{display:none}
  .surfaces{display:flex;flex-wrap:wrap;gap:.5rem;padding-top:.85rem}
  .surfaces :global([aria-pressed="true"]){outline:1px solid #52635a;outline-offset:-1px}
  .thread{flex:1;min-width:0;height:max(22rem,calc(100dvh - 10rem))}
  .run{width:min(16rem,24vw);overflow-wrap:anywhere;border-left:1px solid #dadbd6;padding-left:1rem}
  .run h2{font-size:.875rem}
  @media(max-width:690px){header,.desk{flex-direction:column;align-items:stretch}.thread{flex:none}.run{width:auto;border-left:0;border-top:1px solid #dadbd6;padding:.7rem 0 0}}
</style>
