import {isDeepStrictEqual} from 'node:util';
import type {NativeActionRequest} from '@victframework/application';

type Binding=Readonly<{
  request:NativeActionRequest;release:string;occurrence:number;
  actorId:string;workspaceId:string;sessionId:string;
  authorizes():Promise<boolean>;
}>;
type Actual=Readonly<{release:string;occurrence:number;actorId:string}>;
export type ClaimedFormWrite=Readonly<{
  context:unknown;
  authorizes(request:NativeActionRequest,actual:Actual):Promise<boolean>;
  close():void;
}>;
const leases=new WeakMap<object,(request:NativeActionRequest)=>ClaimedFormWrite|undefined>();

/** Internal brand created only inside the authenticated, selected form route.
 * It never reaches the browser or the extension's ordinary context. A token
 * claims one native dispatch, which may recheck authority multiple times. */
export function wrapSelectedFormWrite(context:unknown,binding:Binding):object{
  const wrapper=Object.freeze({});
  const {request,release,occurrence,actorId,workspaceId,sessionId,authorizes}=binding;
  const input=structuredClone(request.input);
  let claimed=false;
  leases.set(wrapper,(first)=>{
    if(claimed||first!==request||!isDeepStrictEqual(input,first.input))return;
    claimed=true;
    let live=true;
    return Object.freeze({context,close(){live=false;},
      async authorizes(current,actual){
        return live&&current===request&&isDeepStrictEqual(input,current.input)&&
          actual.release===release&&actual.occurrence===occurrence&&actual.actorId===actorId&&
          !!workspaceId&&!!sessionId&&await authorizes()&&live;
      },
    });
  });
  return wrapper;
}

export function selectedFormWrite(context:unknown){
  return typeof context==='object'&&context!==null?leases.get(context):undefined;
}
