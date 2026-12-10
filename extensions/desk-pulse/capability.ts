import {defineCapability,defineContract} from '@victframework/sdk';
import type {RegisteredContribution} from '../../src/extensions/index.ts';

export const deskPulseId='tori.desk-pulse';
export const deskPulseAction=deskPulseId+'.run';
export const deskPulsePermission=deskPulseId+'.execute';
const inspect=deskPulseId+'.inspect', workflow=deskPulseId+'.workflow', revision='1';
const fixture=Object.freeze({summary:'Fictional desk: ready; no handoff pending.'});
const invalid={ok:false as const,issues:[{code:'invalid_type' as const,path:'(root)',message:'Invalid desk pulse data.'}]};
const isRecord=(v:unknown):v is Record<string,unknown> =>
  v!==null&&typeof v==='object'&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null);

export const deskPulseInput=defineContract<Readonly<Record<string,never>>>({
  id:deskPulseId+'.input',revision,expected:'Empty manual check input',
  parse(value){return isRecord(value)&&Reflect.ownKeys(value).length===0?{ok:true,value:Object.freeze({})}:invalid;},
});
export const deskPulseOutput=defineContract<typeof fixture>({
  id:deskPulseId+'.result',revision,expected:'Fictional desk check outcome',
  parse(value){return isRecord(value)&&Reflect.ownKeys(value).length===1&&value.summary===fixture.summary?{ok:true,value:fixture}:invalid;},
});
export const deskPulseCapability=defineCapability({
  id:inspect,revision,effect:'read',permissions:[deskPulsePermission],input:deskPulseInput,output:deskPulseOutput,
  async invoke(input){if(!deskPulseInput.parse(input).ok)throw Error('TORI_DESK_PULSE_INPUT_INVALID');return fixture;},
});
export function deskPulseBindings(implementationDigest:string):readonly RegisteredContribution[]{
  const shared={extensionId:deskPulseId,revision,contract:deskPulseId+'.input-result@1',
    effect:'read' as const,scope:'workspace' as const,implementationDigest};
  return [
    {...shared,id:inspect,kind:'capability',implementation:deskPulseId+'.native@1'},
    {...shared,id:deskPulseAction,kind:'action',implementation:deskPulseId+'.native-action@1'},
    {...shared,id:workflow,kind:'workflow',implementation:deskPulseId+'.native-workflow@1'},
  ];
}
