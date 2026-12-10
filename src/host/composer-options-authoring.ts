import type { UiExtensionDescriptor } from '@victframework/ui';

// Tori's footer composition. Source declares the stock model slot and the agent intent.
export const composerOptionsDescriptor = {
  id: 'tori.composer-options', revision: '1',
  abi: 'vict.ui-component-abi@1', events: ['vict.ui-component-abi@1'],
  rendererImplementationId: 'tori.svelte.composer-options',
  slots: ['model'],
  props: [
    {name:'agentData',type:'string',default:'[]'},
    {name:'agentId',type:'string',default:''},
    {name:'agentEnabled',type:'boolean',default:false},
    {name:'modelVisible',type:'boolean',default:false},
  ],
  outputs: [{name:'agentChange',payload:'string'}],
} satisfies UiExtensionDescriptor;
