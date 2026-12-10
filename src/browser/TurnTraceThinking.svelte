<script lang="ts">
  import {Reasoning} from '@victframework/ui-ai-svelte/patterns';
  import type {ConversationActivity} from '@victframework/ui-ai-svelte';
  let {activity,active}: {activity:ConversationActivity;active:boolean}=$props();
  let seenLive=$state(false);
  $effect(()=>{if(active)seenLive=true;});
</script>
<section aria-label={activity.title}>
  <Reasoning title={activity.title} text={activity.detail??''} running={activity.state==='running'} open={active||seenLive} markdown={false} showIcon={true}/>
</section>
