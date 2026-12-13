import {randomBytes,randomUUID} from 'node:crypto';
import {mkdtempSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {startStage02Preview} from '../../host/stage02-preview.ts';
import {extensionSurfaceEndpoint,parseExtensionActivation,sameExtensionActivation,type NativeFormSurfaceView,type NativeFormProjection,
  type NativeFormResponse,type WorkspaceExtensionSurface} from '../../extensions/ui-contract.ts';
import type {openBuilder} from '../../../extensions/builder/adapter.ts';
import {materializeCandidate} from './staging.mjs';
import {createDeclarativeExtension} from './generated-adapter.ts';
import {names} from './author.mjs';
import {digest} from '../worker/program.mjs';

type Preview=Awaited<ReturnType<typeof startStage02Preview>>;
type Policies=Parameters<typeof openBuilder>[0];
type PreviewRecord=Readonly<{runId:string;recordId:string}>;
type Dependency=Readonly<{assetsDir:string;workerPolicy:Policies['workerPolicy'];historyPageSize:number;onRecord?:(record:PreviewRecord)=>void}>;

export async function openDetachedForm(packet:any,options:Dependency,signal:AbortSignal){
  signal.throwIfAborted();
  const directory=mkdtempSync(join(tmpdir(),'tori-stage04-detached-form-'));
  let preview:Preview|undefined,closed=false;
  const abort=new AbortController();
  const cancel=()=>abort.abort();
  signal.addEventListener('abort',cancel,{once:true});
  async function close(){
    if(closed)return;closed=true;abort.abort();signal.removeEventListener('abort',cancel);
    try{await preview?.close();}finally{await rm(directory,{recursive:true,force:true,maxRetries:8,retryDelay:75});}
  }
  try{
    const files=materializeCandidate(packet,directory),id=files.snapshot.manifest.id,n=names(id);
    const records:PreviewRecord[]=[];
    // Write and history grants apply only to this disposable extension and broker.
    const definition=createDeclarativeExtension({packet,materialized:files,workerPolicy:options.workerPolicy,formSignal:abort.signal,
      hasGrant:req=>req.activation.extensionId===id&&req.grant===n.action,
      history:{pageSize:options.historyPageSize,canRead:req=>!abort.signal.aborted&&req.extensionId===id&&req.resource===n.artifact},
      onRecord:r=>{records.push(r);options.onRecord?.(r);}});
    preview=await startStage02Preview({directory,assetsDir:options.assetsDir,vaultKey:randomBytes(32),
      workspaceExtensions:[definition],bootstrapGeneratedExtensions:[id]});
    const origin=preview.server.origin, host=new URL(origin);
    if(host.protocol!=='http:'||host.hostname!=='127.0.0.1'||host.username||host.password)throw Error('BUILDER_DETACHED_ORIGIN');
    const boot=await fetch(preview.server.bootstrapUrl,{redirect:'manual',signal:abort.signal});
    const cookie=boot.headers.getSetCookie()[0]?.split(';')[0];
    if(boot.status!==303||!cookie)throw Error('BUILDER_DETACHED_REQUIRED');
    async function request(path:string,body?:unknown){
      return fetch(origin+path,{signal:abort.signal,redirect:'error',headers:{cookie:cookie!,
        ...(body===undefined?{}:{origin,'content-type':'application/json'})},
        ...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)})});
    }
    const stateResponse=await request('/api/workspace');
    const state=stateResponse.ok&&await stateResponse.json();
    const surface=state?.extensionSurfaces?.find((s:WorkspaceExtensionSurface)=>s.id===n.route);
    if(!surface)throw Error('BUILDER_DETACHED_REQUIRED');
    const target=extensionSurfaceEndpoint(surface),response=await request(target),view=await response.json();
    const nativeForm=view.nativeForm as NativeFormSurfaceView|undefined;
    if(!response.ok||!sameExtensionActivation(surface.activation,parseExtensionActivation(view.activation))||
      !nativeForm||Object.keys(nativeForm.plan.actions).join('')!==n.action)
      throw Error('BUILDER_DETACHED_REQUIRED');
    signal.throwIfAborted();
    return {form:nativeForm,actionId:n.action,
      async readRecords(cursor?:string):Promise<NativeFormProjection>{
        abort.signal.throwIfAborted();
        const page=await request(cursor===undefined?target:target+'?'+new URLSearchParams({cursor}));
        if(!page.ok)throw Error('BUILDER_DETACHED_RECORDS_UNAVAILABLE');
        const body=await page.json() as {activation?:unknown;projection?:NativeFormProjection};
        if(!body.projection||!sameExtensionActivation(surface.activation,parseExtensionActivation(body.activation)))
          throw Error('BUILDER_DETACHED_RECORDS_UNAVAILABLE');
        abort.signal.throwIfAborted();
        return body.projection;
      },
      async submit(requestId:string,input:unknown){
        if(closed||abort.signal.aborted)return {status:409};
        const result=await request(target,{activation:surface.activation,command:{actionId:n.action,requestId,input}});
        if(result.status===422){
          const validation=await result.json() as NativeFormResponse;
          return {status:result.status,fieldErrors:validation.fieldErrors};
        }
        // Do not expose internal data or cookies in the user-facing projection.
        await result.text();
        return {status:result.status};
      },
      async verifiedEvidence(){
        const inspected=await preview?.inspect();
        if(records.length!==1||!records[0]?.runId||inspected?.layers.installed.state!=='current')throw Error('BUILDER_DETACHED_REQUIRED');
        return digest({kind:'selected-detached-native-stock-form',treeDigest:packet.envelope.treeDigest,
          selectedRelease:surface.activation.releaseVersion,occurrence:surface.activation.selectionOccurrence,
          action:n.action,formVersion:nativeForm.plan.applicationVersion,record:records[0]});
      },
      close,
    };
  }catch(error){await close();throw error;}
}

export async function verifyDetached(packet:any,options:Dependency,signal:AbortSignal){
  const preview=await openDetachedForm(packet,options,signal);
  try{
    const input=Object.fromEntries(packet.brief.fields.filter((f:any)=>f.required).map((f:any)=>[f.name,
      f.codec==='date'?'2026-01-01':f.codec==='https'?'https://example.invalid/fictional-preview':'Fictional detached preview entry']));
    const id=randomUUID();
    if((await preview.submit(id,input)).status!==200||(await preview.submit(id,input)).status!==409)throw Error('BUILDER_DETACHED_REQUIRED');
    signal.throwIfAborted();return await preview.verifiedEvidence();
  }finally{await preview.close();}
}
