<script lang="ts">
  import { Button, List } from '@victframework/ui-svelte';
  import type { NativeFormProjection } from '../extensions/ui-contract';

  let {projection,hasPrevious,loadingPage,previous,next}:{
    projection:NativeFormProjection;hasPrevious:boolean;loadingPage:boolean;previous:()=>void;next:()=>void;
  }=$props();
  const groups = $derived.by(() => {
    const result = new Map<string, {title: string; secondary?: string}[]>();
    const columns = projection.columns.filter(column => column.key !== projection.groupBy);
    for (const row of projection.rows) {
      const group = projection.groupBy ? row.fields[projection.groupBy] ?? '' : '';
      const fields = columns.flatMap(({key,label}) => Object.hasOwn(row.fields,key) && row.fields[key]?.length
        ? [{label,value:row.fields[key]}] : []);
      const title = fields[0]?.value ?? group;
      const secondary = fields.slice(1).map(({label,value}) => label + ': ' + value).join(' · ');
      const items = result.get(group) ?? [];
      items.push({title,...(secondary ? {secondary} : {})});
      result.set(group,items);
    }
    return [...result.entries()];
  });
</script>

<section aria-label="Saved records">
  <h2>Saved records</h2>
  {#if projection.summary?.length}
    <List items={projection.summary.map(({label,value})=>({title:label,secondary:value}))} />
  {/if}
  {#if groups.length}
    {#each groups as [group,items] (group)}
      {#if group}<h3>{group}</h3>{/if}
      <List {items} />
    {/each}
  {:else}
    <List items={[]} emptyMessage="No saved records yet." />
  {/if}
  {#if hasPrevious || projection.nextCursor !== null}
    <nav aria-label="Saved records pages">
      <Button label="Previous records" variant="secondary" disabled={loadingPage || !hasPrevious}
        onclick={previous} />
      <Button label="Next records" variant="secondary" disabled={loadingPage || !projection.nextCursor}
        onclick={next} />
    </nav>
  {/if}
</section>
