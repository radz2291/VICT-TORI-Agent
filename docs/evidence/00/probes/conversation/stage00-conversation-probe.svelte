<script>
  import { Conversation as Chat } from '@victframework/ui-ai-svelte';
  const messages = [{ id: 'stage00-turn', role: 'assistant', text: 'STAGE00_VISIBLE_CHAT' }];
</script>
<Chat {messages} activityDensity="summary">
  {#snippet turnAttachment(_message)}
    <span data-stage00="turn-attachment">STAGE00_ATTACHED_CARD</span>
  {/snippet}
</Chat>
