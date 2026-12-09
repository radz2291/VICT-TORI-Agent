<script lang="ts">
  import Sliders from '@lucide/svelte/icons/sliders-horizontal';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import { setContext } from 'svelte';
  import { UI_PORTAL_TARGET, type UiPortalTarget, type UiSvelteComponentProps } from '@victframework/ui-svelte';
  import { Popover } from '@victframework/ui-svelte/catalog/popover';
  import { Select } from '@victframework/ui-svelte/catalog/select';

  let { props, io }: UiSvelteComponentProps = $props();
  let open = $state(false);
  let outlet = $state<HTMLDivElement>();
  let panel = $state<HTMLDivElement | null>(null);
  const headingId = $props.id();
  setContext<UiPortalTarget>(UI_PORTAL_TARGET, () => panel ?? undefined);
  function agentOptions(raw: unknown): { id: string; label: string }[] {
    if (typeof raw !== 'string') return [];
    try {
      const values: unknown = JSON.parse(raw);
      return Array.isArray(values)
        ? values.filter((entry): entry is { id: string; label: string } => !!entry &&
            typeof entry.id === 'string' && !!entry.id && typeof entry.label === 'string')
        : [];
    } catch { return []; }
  }
  const agents = $derived(agentOptions(props.agentData));
  const selected = $derived(agents.find(item => item.id === props.agentId));
</script>

{#if agents.length || props.modelVisible === true}
  <Popover.Root bind:open>
    <Popover.Trigger type="button" class="composer-options-trigger" aria-label="Chat options" title="Change agent or model">
      <Sliders size={16} aria-hidden="true" /><span>Chat options</span>
    </Popover.Trigger>
    <Popover.Portal to={outlet}>
      <Popover.Content bind:ref={panel} class="vict-controls composer-options-panel"
        aria-labelledby={headingId} side="top" align="start" sideOffset={8} collisionPadding={12}>
        <h2 id={headingId}>Chat options</h2>
        {#if agents.length}
          <div class="option-row">
            <span>Agent</span>
            <Select.Root type="single" value={selected?.id ?? ''} disabled={props.agentEnabled !== true || agents.length === 1 && !!selected}
              onValueChange={id => { if (props.agentEnabled === true && agents.some(item => item.id === id)) io?.emit('agentChange', id); }}>
              <Select.Trigger aria-label="Agent" class="composer-agent-trigger"><span>{selected?.label ?? 'Choose an agent'}</span><ChevronDown size={14} aria-hidden="true" /></Select.Trigger>
              <Select.Portal to={panel ?? undefined}>
                <Select.Content align="start" side="top" sideOffset={5} collisionPadding={12} class="composer-agent-menu">
                  {#each agents as item (item.id)}
                    <Select.Item value={item.id} label={item.label}>{item.label}</Select.Item>
                  {/each}
                </Select.Content>
              </Select.Portal>
            </Select.Root>
          </div>
        {/if}
        {#if props.modelVisible === true}
          <div class="option-row model-row"><span>Model</span>{@render io?.slots?.model?.()}</div>
        {/if}
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>
  <div bind:this={outlet} class="options-outlet"></div>
{/if}

<style>
  .options-outlet{display:contents}
  :global(.vict-ai button.composer-options-trigger){display:inline-flex;align-items:center;gap:.4rem;min-height:2.15rem;padding:0 .55rem;border-radius:var(--tori-radius);color:var(--tori-muted-ink);font:600 .8rem/1.25 var(--tori-font-body)}
  :global(.vict-ai button.composer-options-trigger:is(:hover,[data-state="open"])){background:var(--tori-selected);color:var(--tori-selected-ink)}
  :global(.vict-controls.composer-options-panel){z-index:100;box-sizing:border-box;width:min(22rem,calc(100vw - 1.5rem));padding:.65rem;background:var(--tori-surface);border:1px solid var(--tori-border);border-radius:var(--tori-radius);box-shadow:var(--vict-elevation-high)}
  h2{margin:0 0 .35rem;padding:.1rem .3rem;font:600 .875rem/1.4 var(--tori-font-body)}
  .option-row{display:grid;grid-template-columns:3rem minmax(0,1fr);align-items:center;gap:.4rem;padding:.25rem .3rem}
  .option-row>span{color:var(--tori-muted-ink);font-size:.8rem}
  .option-row :global(.composer-agent-trigger),.option-row :global([data-ui-part="model-trigger"]){display:flex;width:100%;min-width:0;align-items:center;justify-content:space-between;gap:.4rem;min-height:2.2rem;padding:.35rem .5rem;border:1px solid var(--tori-border);border-radius:var(--tori-radius);background:var(--tori-surface);color:var(--tori-ink);text-align:left;font:500 .8rem/1.3 var(--tori-font-body)}
  .option-row :global(.composer-agent-trigger > span){min-width:0;overflow-wrap:anywhere}
  .option-row :global(svg){flex:none}
  :global(.composer-options-panel .tori-inline-model button[data-ui-part="model-trigger"]){display:block;position:relative;height:auto;white-space:normal;overflow-wrap:anywhere;line-height:1.3;padding-inline-end:1.65rem}
  .model-row :global([data-ui-part="model-trigger"] svg){position:absolute;inset-inline-end:.45rem;top:50%;transform:translateY(-50%)}
  :global(.composer-options-panel .composer-agent-menu){z-index:102;max-height:min(45dvh,18rem)}
  :global(.composer-options-panel [data-ui-part="model-menu"]){z-index:103}
  @media(pointer:coarse){
    :global(.vict-ai button.composer-options-trigger),.option-row :global(.composer-agent-trigger),.option-row :global([data-ui-part="model-trigger"]){min-height:2.75rem}
  }
</style>
