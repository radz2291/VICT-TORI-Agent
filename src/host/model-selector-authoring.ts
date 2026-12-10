import { authoringDigest, type UiExtensionDescriptor } from '@victframework/ui';

/** Compiler-only compatibility metadata. Remove when the pinned AI package's
 * plain-Node authoring-metadata export includes the stock ModelSelector. */
const stock: UiExtensionDescriptor = {
  id:'vict.ai.model-selector',
  revision:'1',
  abi:'vict.ui-component-abi@1',
  events:['vict.ui-component-abi@1'],
  rendererImplementationId:'vict.svelte.ai.authoring',
  slots:[],
  styleTargets:['root','surface','model-trigger','model-menu','effort-trigger','effort-menu'],
  props:[
    {name:'data',type:'string',default:'{"version":1,"models":[{"id":"supplied-model","label":"Supplied model"}],"efforts":[]}'},
    {name:'model',type:'string',default:'supplied-model'},
    {name:'effort',type:'string',default:''},
    {name:'inline',type:'boolean',default:false},
    {name:'allowActions',type:'boolean',default:false},
  ],
  outputs:[
    {name:'modelChange',payload:'string',description:'Supplied model id selection request; server validates actual provider use.'},
    {name:'effortChange',payload:'string',description:'Supplied effort id selection request.'},
  ],
  inspectionLimits:['data requires strict version 1 JSON: models and optional efforts arrays, unique nonempty ids/labels and string groups, without application-imposed count/text/JSON-size quotas. Unknown fields rejected. Does not configure credentials or providers.'],
};
export const modelSelectorDescriptorDigest = '10f1846e64dfcc40e3c38bc5ed626e4ca55a004bb7ccdbacc66e0ed55b96510f';
export function isPinnedModelSelector(value: unknown) {
  return !!value && authoringDigest(value) === modelSelectorDescriptorDigest;
}
if (!isPinnedModelSelector(stock)) throw new Error('TORI_MODEL_SELECTOR_DESCRIPTOR_DRIFT');
export const modelSelectorAuthoringDescriptor = Object.freeze(stock);
