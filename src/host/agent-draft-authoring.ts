import { authoringDigest, type UiExtensionDescriptor } from '@victframework/ui';
import { nativeDraftCompilerContracts } from './native-draft-save.ts';

/** Server compiler projection of the selected package's stock catalog Button.
 * Svelte verifies the runtime catalog descriptor matches this metadata. */
export const agentDraftButtonDescriptor = Object.freeze({
  id:'vict.catalog.button',
  revision:'1',
  abi:'vict.ui-component-abi@1',
  events:['vict.ui-component-abi@1'],
  props:[
    {name:'label',type:'string',default:''},
    {name:'disabled',type:'boolean',default:false},
    {name:'loading',type:'boolean',default:false},
  ],
  outputs:[{name:'press',payload:'void',description:'Fires on activation while not disabled/loading.'}],
  rendererImplementationId:'vict.svelte.catalog',
  styleTargets:['root'],
} satisfies UiExtensionDescriptor);
export const agentDraftButtonDigest='89aa541178fbf7fddd7f2347372eba8404e56e69cf6b7a4f8f98d2c126a1ac80';
export function isPinnedAgentDraftButton(descriptor:unknown){
  return !!descriptor&&authoringDigest(descriptor)===agentDraftButtonDigest;
}
if(!isPinnedAgentDraftButton(agentDraftButtonDescriptor))throw Error('TORI_DRAFT_BUTTON_DESCRIPTOR_DRIFT');
export const agentDraftCompilerCatalog=Object.freeze({
  contracts:nativeDraftCompilerContracts,
  uiExtensions:[agentDraftButtonDescriptor],
});
