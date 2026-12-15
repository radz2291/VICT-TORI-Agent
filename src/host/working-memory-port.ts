import {MemoryLibSQL} from '@mastra/libsql';
import {createOwnerWorkingMemoryController,OwnerWorkingMemoryError,type OwnerWorkingMemoryScope} from './owner-working-memory.ts';

type Resolve=(sessionId:string)=>Readonly<{
  scope:OwnerWorkingMemoryScope;
  domain:()=>Promise<unknown>;
  stillCurrent:()=>boolean;
}>|undefined;

const fields=(value:Record<string,unknown>,keys:readonly string[])=>
  Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
const invalid=()=>{throw new OwnerWorkingMemoryError('invalid');};
export const workingMemoryBodyLimit=128*1024*6+4096;
const noteLimit=128*1024;
export function createOwnerWorkingMemoryPort(resolve:Resolve){
  async function controller(sessionId:string,open:()=>boolean){
    const binding=open()?resolve(sessionId):undefined;
    if(!binding)throw new OwnerWorkingMemoryError('unavailable');
    const stillCurrent=()=>open()&&binding.stillCurrent();
    const domain=await binding.domain();
    if(!stillCurrent()||!(domain instanceof MemoryLibSQL))throw new OwnerWorkingMemoryError('unavailable');
    return {agentId:binding.scope.agentId,port:createOwnerWorkingMemoryController(domain,binding.scope,{stillCurrent}),stillCurrent};
  }
  return Object.freeze({
    async inspect(sessionId:string,open:()=>boolean){
      const {agentId,port,stillCurrent}=await controller(sessionId,open);
      const still=await port.inspect();
      if(!stillCurrent())throw new OwnerWorkingMemoryError('unavailable');
      return {agentId,...still};
    },
    async change(value:Record<string,unknown>,open:()=>boolean){
      const {sessionId,action,revision,text,enabled}=value;
      if(typeof sessionId!=='string'||typeof revision!=='string'||!/^[0-9a-f]{64}$/u.test(revision))return invalid();
      const {agentId,port,stillCurrent}=await controller(sessionId,open);
      let result;
      if(action==='set-enabled'&&typeof enabled==='boolean'&&fields(value,['sessionId','action','revision','enabled'])){
        result=await port.change({action,revision,enabled});
      }else if(action==='delete'&&fields(value,['sessionId','action','revision'])){
        result=await port.change({action,revision});
      }else if(action==='replace'&&typeof text==='string'&&text.length>0&&text.length<=noteLimit&&
        Buffer.byteLength(text)<=noteLimit&&!/[\u0000\uD800-\uDFFF]/u.test(text)&&fields(value,['sessionId','action','revision','text'])){
        result=await port.change({action,revision,text});
      }else return invalid();
      if(!stillCurrent())throw new OwnerWorkingMemoryError('unavailable');
      return {agentId,...result};
    },
  });
}
export type OwnerWorkingMemoryPort=ReturnType<typeof createOwnerWorkingMemoryPort>;
