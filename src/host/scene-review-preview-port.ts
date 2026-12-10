import {fileURLToPath} from 'node:url';
import type {UiExtensionDescriptor,UiLocalStateDecl,UiRenderPlan} from '@victframework/ui';
import {parseSceneReviewIntent,SCENE_REVIEW_ACTIONS,type createSceneReviewRuntime} from './scene-review-runtime.ts';
import type {SceneReviewErrorCode,SceneReviewIntent,SceneReviewProjection} from '../workspace/scene-review-store.ts';
import {parseSceneDraftIntent,SCENE_DRAFT_ACTIONS,type SceneDraftIntent,type SceneDraftProjection} from './scene-review-draft.ts';
import {parseSceneArtifactIntent,SCENE_ARTIFACT_ACTIONS,type SceneArtifactIntent,type SceneArtifactOutcome,
  type createStage03ArtifactDomain} from './stage03-artifacts.ts';
type ArtifactDomain=ReturnType<typeof createStage03ArtifactDomain>;

export const sceneReviewEndpoint='/api/scene-review';
type Release=Readonly<{applicationVersion:string;selectionOccurrence:string;uiSourceDigest:string}>;
type Document=Readonly<{release:Release;plan:UiRenderPlan;localState:Readonly<Record<string,UiLocalStateDecl>>}>;
type Reference=Readonly<{id:string;title:string;revision:number}>;
type Intent=SceneReviewIntent|SceneDraftIntent|SceneArtifactIntent;
export interface SceneReviewPreviewPort {
  read(sessionId:string):Promise<Readonly<{
    release:Release;
    document:Document;
    artifactDocument?:Document;
    projection:SceneReviewProjection&{draft?:SceneDraftProjection;artifact?:Reference};
  }>|undefined>;
  dispatch(sessionId:string,command:Readonly<{release:Release;intent:Intent}>):Promise<
    {ok:true;turnId?:string}|{ok:false;code:SceneReviewErrorCode|'STALE_RELEASE'|'NOT_ACTIVE'}|SceneArtifactOutcome
  >;
  readArtifact(sessionId:string,artifactId:string,revision?:number):ReturnType<ArtifactDomain['read']>;
  readChanges(sessionId:string,artifactId:string,cursor:number):ReturnType<ArtifactDomain['changes']>;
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
  const actionId=wire.actionId;
  const intent=actionId===SCENE_REVIEW_ACTIONS.start||actionId===SCENE_REVIEW_ACTIONS.answer?
    parseSceneReviewIntent({...input,action:actionId===SCENE_REVIEW_ACTIONS.start?'start':'answer'}):
    actionId===SCENE_DRAFT_ACTIONS['draft-start']||actionId===SCENE_DRAFT_ACTIONS['draft-stop']?
      parseSceneDraftIntent({...input,action:actionId===SCENE_DRAFT_ACTIONS['draft-start']?'draft-start':'draft-stop'}):
      actionId===SCENE_ARTIFACT_ACTIONS['save-brief']||actionId===SCENE_ARTIFACT_ACTIONS['observe-brief']?
        parseSceneArtifactIntent({...input,action:actionId===SCENE_ARTIFACT_ACTIONS['save-brief']?'save-brief':'observe-brief'}):
        undefined;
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

const catalogIds=new Set(['vict.catalog.button@1','vict.catalog.radio-group@1','vict.catalog.switch@1']);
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
