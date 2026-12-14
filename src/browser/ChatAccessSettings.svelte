<script lang="ts">
  import { Button } from '@victframework/ui-svelte/catalog/button';
  import { Select } from '@victframework/ui-svelte/catalog/select';
  import type { ChatAccessItem, ChatAccessKind, ChatAccessPort, ChatAccessView } from './chat-access-port';

  let { kind, view, port, update }: {
    kind: ChatAccessKind;
    view: ChatAccessView;
    port: ChatAccessPort;
    update: (next: ChatAccessView) => void;
  } = $props();
  let selected = $state('');
  let busy = $state(false);
  let error = $state('');
  let agent = $derived(view.agents.find(row => row.id === selected) ?? view.agents[0]);
  let items = $derived(agent ? (kind === 'tool' ? view.tools[agent.id] : view.skills[agent.id]) ?? [] : []);
  let label = $derived(kind === 'tool' ? 'Tools' : 'Skills');

  async function change(item: ChatAccessItem) {
    if (!agent || !item.canAssign || busy) return;
    busy = true;
    error = '';
    try {
      update(await port.change({kind,id:item.id,agentId:agent.id,revision:view.revision,enabled:!item.assigned}));
    } catch {
      error = 'The assignment could not be changed. Check the current settings and try again.';
      const current = await port.read().catch(() => undefined);
      if (current) update(current);
    } finally {
      busy = false;
    }
  }
</script>

<section class="access" aria-label={label}>
  <h2>{label}</h2>
  {#if agent}
    <div class="agent">
      <label for={'access-agent-' + kind}>Agent</label>
      <Select.Root type="single" value={agent.id} onValueChange={(id) => { selected = id; error = ''; }} disabled={busy}>
        <Select.Trigger id={'access-agent-' + kind} aria-label="Agent">{agent.title}</Select.Trigger>
        <Select.Portal>
          <Select.Content>
            {#each view.agents as option (option.id)}
              <Select.Item value={option.id} label={option.title}>{option.title}</Select.Item>
            {/each}
          </Select.Content>
        </Select.Portal>
      </Select.Root>
    </div>
    {#if error}<p role="alert">{error}</p>{/if}
    {#if items.length}
      <ul>
        {#each items as item (item.id)}
          <li>
            <div>
              <h3>{item.title}</h3>
              <p>{item.origin} · {item.version}</p>
              <p>{item.description}</p>
              {#if item.approval}<p>Requires approval before it runs.</p>{/if}
              {#if item.reason}<p>{item.reason}</p>{/if}
            </div>
            {#if item.canAssign}
              <Button.Root type="button" aria-pressed={item.assigned} aria-label={'Allow ' + item.title} disabled={busy} onclick={() => change(item)}>
                {item.assigned ? 'On' : 'Off'}
              </Button.Root>
            {/if}
          </li>
        {/each}
      </ul>
    {:else}
      <p>No {label.toLowerCase()} are installed.</p>
    {/if}
  {/if}
</section>

<style>
  .access, .agent, ul { display: grid; gap: .8rem; }
  .agent { max-width: 19rem; gap: .35rem; }
  ul { list-style: none; margin: 0; padding: 0; }
  li { display: grid; grid-template-columns: minmax(0,1fr) auto; gap: .75rem; align-items: start; border-bottom: 1px solid var(--tori-border); padding: .75rem 0; }
  h2, h3, p { margin: 0; }
  li p { margin-top: .3rem; color: var(--tori-muted-ink); }
</style>
