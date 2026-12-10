import {fileURLToPath} from 'node:url';
import type {UiExtensionDescriptor,UiLocalStateDecl,UiRenderPlan} from '@victframework/ui';
import {parseSceneReviewIntent,SCENE_REVIEW_ACTIONS,type createSceneReviewRuntime} from './scene-review-runtime.ts';
import type {SceneReviewErrorCode,SceneReviewIntent,SceneReviewProjection} from '../workspace/scene-review-store.ts';

export const sceneReviewEndpoint='/api/scene-review';
type Release=Readonly<{applicationVersion:string;selectionOccurrence:string;uiSourceDigest:string}>;
export interface SceneReviewPreviewPort {
  read(sessionId:string):Promise<Readonly<{
    release:Release;
    document:{release:Release;plan:UiRenderPlan;localState:Readonly<Record<string,UiLocalStateDecl>>};
    projection:SceneReviewProjection;
  }>|undefined>;
  dispatch(sessionId:string,command:Readonly<{release:Release;intent:SceneReviewIntent}>):Promise<
    {ok:true}|{ok:false;code:SceneReviewErrorCode|'STALE_RELEASE'}
  >;
}

const object=(x:unknown)=>x&&typeof x==='object'&&!Array.isArray(x)?x as Record<string,unknown>:undefined;
const key=(x:unknown):x is string=>typeof x==='string'&&/^[\w.:-]{1,128}$/.test(x);
export function parseSceneReviewPreviewCommand(value:unknown){
  const body=object(value);
  if(!body||Object.keys(body).length!==2)return;
  const release=object(body.release),wire=object(body.intent);
  if(!release||Object.keys(release).length!==3||!key(release.applicationVersion)||
    !key(release.selectionOccurrence)||!key(release.uiSourceDigest)||!wire||Object.keys(wire).length!==2)return;
  const input=object(wire.input);
  if(!input||Object.hasOwn(input,'action'))return;
  const action=wire.actionId===SCENE_REVIEW_ACTIONS.start?'start':wire.actionId===SCENE_REVIEW_ACTIONS.answer?'answer':undefined;
  if(!action)return;
  const intent=parseSceneReviewIntent({...input,action});
  if(!intent)return;
  return {release:{applicationVersion:release.applicationVersion,selectionOccurrence:release.selectionOccurrence,
    uiSourceDigest:release.uiSourceDigest},intent};
}

export function sceneReviewAuthoringContracts(runtime:ReturnType<typeof createSceneReviewRuntime>|undefined){
  const ids=SCENE_REVIEW_ACTIONS;
  return (runtime?.contracts??[]).map(({id,revision})=>({id,revision,
    ...(id===ids.start+'.input'?{presentationFields:{note:'string'}}:
      id===ids.answer+'.input'?{presentationFields:{questionId:'string',questionRevision:'number',optionId:'string'}}:{}),
  }));
}

const catalogIds=new Set(['vict.catalog.button@1','vict.catalog.radio-group@1']);
let descriptors:Promise<readonly UiExtensionDescriptor[]>|undefined;
export function loadSceneReviewDescriptors(){
  // The public stock authoring entry is TypeScript source. Use Vite's existing
  // pinned bundler dependency to load its metadata; no renderer or app code.
  return descriptors??=(async()=>{
    const {build}=await import('esbuild');
    const result=await build({entryPoints:[fileURLToPath(import.meta.resolve('@victframework/ui-svelte/authoring'))],
      write:false,bundle:true,format:'esm',platform:'node'});
    const {catalogAuthoringRegistrations}=await import('data:text/javascript;base64,'+
      Buffer.from(result.outputFiles[0]!.contents).toString('base64')) as {
        catalogAuthoringRegistrations:readonly {descriptor:UiExtensionDescriptor}[];
      };
    const selected=catalogAuthoringRegistrations.map(row=>row.descriptor).filter(row=>catalogIds.has(row.id+'@'+row.revision));
    if(selected.length!==catalogIds.size||new Set(selected.map(row=>row.id+'@'+row.revision)).size!==catalogIds.size)
      throw new Error('TORI_SCENE_REVIEW_STOCK_CATALOG_UNAVAILABLE');
    return Object.freeze(selected);
  })();
}
