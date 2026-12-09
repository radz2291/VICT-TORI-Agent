<script lang="ts">
  import ArrowLeft from '@lucide/svelte/icons/arrow-left';
  import SettingsIcon from '@lucide/svelte/icons/settings';
  import { onMount } from 'svelte';
  import { Conversation } from '@victframework/ui-ai-svelte';
  import { PromptInput, Reasoning, Tool } from '@victframework/ui-ai-svelte/patterns';
  import { ControlScope } from '@victframework/ui-svelte';
  import { Select } from '@victframework/ui-svelte/catalog/select';
  import { Button } from '@victframework/ui-svelte/catalog/button';
  import NativeConversation from './NativeConversation.svelte';
  import Environment from './Environment.svelte';
  import { acceptReasoning, type ReasoningView } from './reasoning-view';
  import type { NativeConversationDispatch, OneMessageModelChoice, WorkspacePort, WorkspaceView } from './port';

  let { port }: { port?: WorkspacePort } = $props();
  let view = $state.raw<WorkspaceView>();
  let error = $state('');
  let nativeConversationRequired = $state(false);
  let disconnected = $state(false);
  let draft = $state('');
  let oneMessageChoice = $state<OneMessageModelChoice>();
  let pending = $state(false);
  let reasoning = $state.raw<ReasoningView>();
  let stoppedReasoningTurn: string|undefined;
  let pendingSend: {sessionId:string;requestId:string;text:string}|undefined;
  let showEnvironment = $state(typeof window!=='undefined'&&window.location.hash==='#environment');
  let openedEnvironment = $state(typeof window!=='undefined'&&window.location.hash==='#environment');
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
      if (view?.sessionId !== next.sessionId) { draft = ''; oneMessageChoice=undefined; }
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
  function clearReasoningForStop(turnId: string) {
    if (view?.run?.phase !== 'running' || view.run.id !== turnId) return;
    stoppedReasoningTurn=turnId;
    reasoning=undefined;
  }
  const dispatchNative: NativeConversationDispatch = async intent => {
    const dispatch=port?.dispatchNativeConversation;
    if (!dispatch) return {ok:false};
    if (intent.actionId==='tori.conversation.stop') clearReasoningForStop(intent.runId);
    return dispatch(intent);
  };
  function stop() {
    const host = port;
    const run = view?.run;
    if (host && run?.phase==='running') {
      clearReasoningForStop(run.id);
      void request(() => host.stop(), 'Could not stop the response. Try again.');
    }
  }
  let hasSettings = $derived(!!(port?.instructions || port?.providerConnections || view?.modelSelection));
</script>

<ControlScope>
  <div class="tori-shell">
    <aside class="sidebar" aria-label="Tori workspace">
      <div class="brand"><span class="brand-mark" aria-hidden="true">T</span><span>Tori</span></div>
      {#if view}
        <nav class="conversation-nav" aria-label="Conversations">
          <p class="eyebrow">Conversations</p>
          {#each view.sessions as item (item.id)}
            <Button.Root type="button" class="conversation-link" aria-current={!showEnvironment && item.id === session?.id ? 'page' : undefined}
              disabled={pending} onclick={() => {showEnvironment = false; if(item.id !== session?.id) select('session',item.id);}}>
              <span>{item.title}</span>
            </Button.Root>
          {/each}
        </nav>
      {/if}
      <div class="sidebar-bottom">
        {#if hasSettings}<Button.Root type="button" class="settings-link" aria-pressed={showEnvironment} onclick={openEnvironment}><SettingsIcon size={16} aria-hidden="true" /> Settings</Button.Root>{/if}
        {#if view?.qualificationMode}<small>Local preview</small>{/if}
      </div>
    </aside>

    <main class="surface">
      <header class="topbar">
        <div class="heading">
          <span class="mobile-brand" aria-hidden="true">T</span>
          <h1>{showEnvironment && view ? 'Settings' : session?.title ?? 'Tori'}</h1>
        </div>
        {#if view}
          <div class="quick-controls">
            {#if view.sessions.length > 1 && !showEnvironment}
              <div class="mobile-switcher">
                <Select.Root type="single" value={session?.id ?? ''} onValueChange={(id) => select('session',id)} disabled={pending}>
                  <Select.Trigger aria-label="Switch conversation">Chats</Select.Trigger>
                  <Select.Portal><Select.Content>{#each view.sessions as item (item.id)}<Select.Item value={item.id} label={item.title}>{item.title}</Select.Item>{/each}</Select.Content></Select.Portal>
                </Select.Root>
              </div>
            {/if}
            {#if hasSettings}
              <Button.Root type="button" class={showEnvironment ? "top-settings" : "top-settings only-mobile"} aria-label={showEnvironment ? undefined : "Open settings"} title={showEnvironment ? undefined : "Settings"} onclick={() => showEnvironment ? showEnvironment = false : openEnvironment()}>
                {#if showEnvironment}<ArrowLeft size={16} aria-hidden="true" /> Back to chat{:else}<SettingsIcon size={17} aria-hidden="true" />{/if}
              </Button.Root>
            {/if}
          </div>
        {/if}
      </header>

      {#if error}<p class="workspace-error" role="alert">{error}</p>{/if}
      {#if !port || disconnected}
        <div class="workspace-message"><h2>Workspace not connected</h2><p>Open Tori from its local host to return to your conversations.</p></div>
      {:else if view}
        {#if hasSettings && openedEnvironment}
          <div class="settings-page" hidden={!showEnvironment}>
            <Environment active={showEnvironment} providerConnections={port.providerConnections} port={port.instructions}
              modelSelection={view.modelSelection} selectModel={port.selectModel} />
            {#if view.qualificationMode}<p class="preview-note">{view.qualificationMode === 'synthetic' ? 'Local test workspace. Replies use a simulated provider.' : 'Local test workspace. Connections and chats belong to this preview.'}</p>{/if}
          </div>
        {/if}
        <div class="chat-page" hidden={showEnvironment}>
          {#if view.agents.length > 1 || view.modelSelection || view.oneMessageModels?.models.length}
            <div class="chat-controls">
              {#if view.agents.length > 1}
                <Select.Root type="single" value={agent?.id ?? ''} onValueChange={(id) => select('agent', id)} disabled={pending}>
                  <Select.Trigger aria-label="Agent">{agent?.title ?? 'Choose agent'}</Select.Trigger>
                  <Select.Portal><Select.Content>{#each view.agents as item (item.id)}<Select.Item value={item.id} label={item.title}>{item.title}</Select.Item>{/each}</Select.Content></Select.Portal>
                </Select.Root>
              {/if}
              {#if view.oneMessageModels?.models.length || oneMessageChoice}
                <Select.Root type="single" value={oneMessageChoice ? (oneMessageChoice.settingsRevision===view.oneMessageModels?.revision ? oneMessageChoice.id : '') : 'default'} disabled={running}
                  onValueChange={id=>{const models=view?.oneMessageModels;
                    oneMessageChoice=id&&id!=='default'&&models?.models.some(option=>option.id===id)
                      ? {id,settingsRevision:models.revision}:undefined;}}>
                  <Select.Trigger aria-label="Model for this message">{oneMessageChoice
                    ? (oneMessageChoice.settingsRevision===view.oneMessageModels?.revision
                      ? (view.oneMessageModels?.models.find(item=>item.id===oneMessageChoice?.id)?.title ?? 'Choose model again')
                      : 'Choose model again')
                    : (view.oneMessageModels?.models.find(item=>item.id===view.oneMessageModels?.selectedModelId)?.title
                      ? 'Default: '+view.oneMessageModels?.models.find(item=>item.id===view.oneMessageModels?.selectedModelId)?.title
                      : 'Model for this message')}</Select.Trigger>
                  <Select.Portal><Select.Content>
                    <Select.Item value="default" label="Use workspace default">Use workspace default</Select.Item>
                    {#each view.oneMessageModels?.models ?? [] as item (item.id)}
                      <Select.Item value={item.id} label={item.title}>{item.title}</Select.Item>
                    {/each}
                  </Select.Content></Select.Portal>
                </Select.Root>
              {/if}
              {#if view.modelSelection}<Button.Root type="button" class="model-link" onclick={openEnvironment}>{view.modelSelection.models.find(item=>item.id===view?.modelSelection?.selectedModelId)?.title ?? 'Choose model'}</Button.Root>{/if}
            </div>
          {/if}
          {#if nativeConversationRequired && hasSettings && !running && !view.run && !view.messages.length && view.nativeConversation?.projection && !view.nativeConversation.projection.canSend && !view.nativeConversation.projection.canChooseModel}
            <div class="first-use">
              <p>Set up a model to send your first message.</p>
              <Button.Root type="button" onclick={openEnvironment}>Set up a model</Button.Root>
            </div>
          {/if}
          <div class="thread">
            {#if nativeConversationRequired}
              {@const native = view.nativeConversation}
              {@const projection = native?.mode === 'required' &&
                native.projection?.revision === view.revision &&
                native.projection.sessionId === view.sessionId &&
                native.projection.activeRunId === (running ? view.run?.id : null)
                ? native.projection : undefined}
              <NativeConversation release={native?.release} document={native?.document} {projection}
                agentId={view.agentId} hostDispatch={port.dispatchNativeConversation ? dispatchNative : undefined} modelChoice={oneMessageChoice}
                onModelUsed={choice=>{if(oneMessageChoice?.id===choice.id&&oneMessageChoice.settingsRevision===choice.settingsRevision)oneMessageChoice=undefined;}} />
            {:else}
              <Conversation messages={view.messages} busy={running} emptyMessage={session ? 'How can I help?' : 'Choose a conversation to begin.'}>
                {#snippet composer()}
                  {#if session && agent}
                    <PromptInput bind:value={draft} busy={running || pending} onSend={send} onStop={running && !pending ? stop : undefined} />
                  {/if}
                {/snippet}
              </Conversation>
            {/if}
          </div>
          {#if view.run}
            {@const phase = view.run.phase}
            <div class="response-status" aria-label="Current response">
              <p class:quiet-complete={phase==='completed'} role="status">{({running:'Responding',completed:'Response complete',cancelled:'Response stopped',failed:'Response failed',interrupted:'Response interrupted'})[phase]}</p>
              {#if running && reasoning?.turnId === view.run.id}
                {#if reasoning.unavailable}<p role="status">Earlier reasoning isn't replayed after reconnecting.</p>{/if}
                {#if reasoning.segment}
                  <!-- A provider can close a segment before the next paint. Keep the stock disclosure's default open for the active turn; the reader can still close it. -->
                  {#key reasoning.segment.id}
                    <section class="vict-ai" aria-label={reasoning.segment.title}><Reasoning text={reasoning.segment.text} title={reasoning.segment.title} running={reasoning.segment.running} open={running} markdown={false} /></section>
                  {/key}
                  {#if reasoning.segment.interrupted}<p role="status">This reasoning was interrupted and is incomplete.</p>{/if}
                {/if}
              {/if}
              {#if view.run.activity.length || view.run.tools.length}
                <details class="response-details">
                  <summary>Response details</summary>
                  {#if view.run.activity.length}<ul>{#each view.run.activity as item (item.id)}<li>{item.label}</li>{/each}</ul>{/if}
                  {#each view.run.tools as item (item.id)}<div class="vict-ai"><Tool title={item.label + ' · ' + item.state} state={item.state} /></div>{/each}
                </details>
              {/if}
            </div>
          {/if}
        </div>
      {:else if !error}
        <p class="workspace-message" role="status">Opening Tori…</p>
      {/if}
    </main>
  </div>
</ControlScope>

<style>
  :global(body){margin:0;background:#fafaf8;color:#252722;font-family:system-ui,-apple-system,"Segoe UI",sans-serif}
  :global([hidden]){display:none!important}
  .tori-shell{--rule:#e4e5df;--ink:#252722;--muted:#666962;--paper:#fff;display:grid;grid-template-columns:minmax(12rem,16rem) minmax(0,1fr);min-height:100dvh}
  .sidebar{box-sizing:border-box;display:flex;flex-direction:column;gap:2.2rem;background:#f3f4ef;border-right:1px solid var(--rule);padding:1.25rem 1rem;position:sticky;top:0;height:100dvh;overflow:auto}
  .brand,.heading{display:flex;align-items:center;gap:.65rem;min-width:0}
  .brand{font-size:1.22rem;font-weight:690;letter-spacing:-.035em;padding:.125rem .4rem}
  .brand-mark,.mobile-brand{display:grid;place-items:center;width:2rem;height:2rem;border-radius:.65rem;background:#34423a;color:#fff;font:600 1rem Georgia,serif}
  .mobile-brand,.mobile-switcher{display:none}
  .eyebrow{margin:0 .55rem .55rem;color:var(--muted);font-size:.72rem;font-weight:640;letter-spacing:.07em;text-transform:uppercase}
  .conversation-nav{display:grid;gap:.25rem}
  .sidebar :global(.conversation-link),.sidebar :global(.settings-link){display:flex;justify-content:flex-start;min-width:0;width:100%;min-height:2.55rem;padding:.45rem .55rem;background:transparent;border:1px solid transparent;border-radius:.6rem;color:var(--ink);font-size:.875rem;box-shadow:none;text-align:left}
  .sidebar :global(.conversation-link span){overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .sidebar :global(.conversation-link:hover),.sidebar :global(.settings-link:hover){background:#e8ebe3}
  .sidebar :global([aria-current="page"]),.sidebar :global([aria-pressed="true"]){background:#e4e9df;border-color:#dce3d7;font-weight:620}
  .sidebar-bottom{margin-top:auto;display:grid;gap:.55rem}
  .sidebar-bottom small{padding-inline:.55rem;color:var(--muted);font-size:.75rem}
  .surface{box-sizing:border-box;display:flex;flex-direction:column;min-width:0;min-height:100dvh}
  .topbar{box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;gap:.7rem;min-height:3.85rem;padding:.65rem clamp(.85rem,3vw,2rem);border-bottom:1px solid var(--rule);background:#fafaf8}
  h1{margin:0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:1rem;font-weight:630;letter-spacing:-.014em}
  .quick-controls,.chat-controls{display:flex;align-items:center;gap:.45rem;flex-wrap:wrap}
  .topbar :global(.top-settings),.chat-controls :global(.model-link){background:transparent;color:var(--ink);border:1px solid var(--rule);box-shadow:none;border-radius:.6rem;min-height:2.35rem;font-size:.8rem;padding-inline:.7rem}
  .topbar :global(.top-settings),.sidebar :global(.settings-link){gap:.45rem;align-items:center}.topbar :global(.only-mobile){display:none;min-width:2.4rem;padding:0;justify-content:center}
  .chat-page{display:flex;flex-direction:column;box-sizing:border-box;gap:.6rem;width:min(100%,52rem);height:calc(100dvh - 3.85rem);min-height:25rem;margin-inline:auto;padding:.85rem clamp(.75rem,3vw,1.5rem) 1rem}
  .chat-controls{flex:none;min-width:0}.chat-controls :global(button[aria-label="Agent"]){width:auto;max-width:100%;min-height:2.35rem;padding-inline:.75rem;font-size:.8rem}
  .thread{flex:1;min-height:0;min-width:0}
  .thread > :global(section),.thread :global(.vict-ai:has(>.vict-ai-conversation)){height:100%;min-height:0}
  .thread :global(.vict-ai-conversation){color:var(--ink);font-size:.94rem}
  .thread :global(.vict-ai-empty){margin:clamp(1rem,14vh,8rem) auto 0;padding:.75rem;color:var(--ink);font-weight:650;font-size:clamp(1.6rem,5vw,2.35rem);letter-spacing:-.05em}
  .thread :global(.vict-ai-composer){border-color:#d9ddd4;border-radius:1rem;background:var(--paper);box-shadow:0 4px 18px #2527220b}
  .first-use{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:.45rem .9rem;padding:.65rem .8rem;border:1px solid #dce3d7;border-radius:.75rem;background:#eef1eb;font-size:.87rem}
  .first-use p,.response-status p{margin:0}
  .response-status{flex:none;color:var(--muted);font-size:.8rem;max-height:30dvh;overflow:auto}
  .response-details summary{color:#50564e;cursor:pointer;padding:.25rem 0;font-size:.8rem}
  .quiet-complete{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
  .settings-page{box-sizing:border-box;width:min(100%,52rem);margin-inline:auto;padding:clamp(.8rem,3vw,1.75rem)}
  .preview-note,.workspace-message,.workspace-error{color:var(--muted);font-size:.88rem}
  .workspace-message,.workspace-error{margin:1rem 1.5rem}
  .tori-shell :global(:focus-visible){outline:2px solid #3d654c;outline-offset:2px}
  @media(max-width:700px){
    .tori-shell{grid-template-columns:minmax(0,1fr)}
    .sidebar{display:none}
    .topbar :global(.only-mobile){display:inline-flex}
    .mobile-brand,.mobile-switcher{display:grid}
    .topbar{min-height:3.85rem}
    .mobile-brand{flex:none}
    .heading{flex:1}
    .quick-controls{flex:none}
  }
</style>
