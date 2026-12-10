<script lang="ts">
  import Check from '@lucide/svelte/icons/check';
  import Info from '@lucide/svelte/icons/info';
  import X from '@lucide/svelte/icons/x';
  import { Button } from '@victframework/ui-svelte/catalog/button';

  let { message, dismiss, kind='success' }: {
    message: string; dismiss: () => void; kind?: 'success'|'warning';
  } = $props();
  let held = $state(false);
  $effect(() => {
    if (!message || held || kind!=='success') return;
    const timer = setTimeout(dismiss, 5500);
    return () => clearTimeout(timer);
  });
</script>

<div class="live" role="status" aria-atomic="true">{message}</div>
{#if message}
  <div class="toast" role="group" aria-label="Settings notification" onpointerenter={() => held=true} onpointerleave={() => held=false}
    onfocusin={() => held=true} onfocusout={(e) => { if(!e.currentTarget.contains(e.relatedTarget as Node|null)) held=false; }}>
    {#if kind==='warning'}<Info size={16} aria-hidden="true" />{:else}<Check size={16} aria-hidden="true" />{/if}
    <span aria-hidden="true">{message}</span>
    <Button.Root type="button" class="toast-close" aria-label="Dismiss notification" title="Dismiss notification" onclick={() => {held=false; dismiss();}}><X size={15} aria-hidden="true" /></Button.Root>
  </div>
{/if}

<style>
  .live{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
  .toast{box-sizing:border-box;position:fixed;inset:auto 1rem max(1rem,env(safe-area-inset-bottom)) auto;z-index:30;display:flex;align-items:center;gap:.6rem;max-width:min(24rem,calc(100vw - 2rem));padding:.55rem .65rem .55rem .85rem;background:var(--tori-surface);color:var(--tori-ink);border:1px solid var(--tori-border);border-radius:var(--tori-radius);box-shadow:var(--tori-shadow);font-size:.84rem;line-height:1.4}
  .toast span{overflow-wrap:anywhere}.toast :global(svg){flex:none}
  .toast :global(.toast-close){margin-left:auto;min-width:1.9rem;min-height:1.9rem;padding:.3rem;border:0;box-shadow:none;background:transparent;color:var(--tori-muted-ink)}
</style>
