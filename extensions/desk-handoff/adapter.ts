import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import type {TrustedWorkspaceExtension} from '../../src/extensions/ui-contract.ts';

const title='Desk Handoff';
const id='tori.desk-handoff.notes';
const revision='1';

export const deskHandoffExtension:TrustedWorkspaceExtension={
  directory:fileURLToPath(new URL('./',import.meta.url)),
  implementationDigest:'sha256:'+createHash('sha256').update(readFileSync(new URL(import.meta.url))).digest('hex'),
  title,
  description:'See what the next library desk shift needs to know.',
  open(host){
    return {
      documents:[{module:'declarations/handoff.yaml',id,revision}],
      surfaces:[{
        id:'tori.desk-handoff.workspace',revision,title,
        async handle(request){
          if(request.tail!==''&&request.tail!=='/')return {status:404,body:{error:'SURFACE_NOT_FOUND'}};
          if(request.method!=='GET')return {status:405,body:{error:'READ_ONLY_SURFACE'}};
          const document=await host.readDocument(id,revision);
          return document ? {status:200,body:{document}} : {status:404,body:{error:'DOCUMENT_NOT_SELECTED'}};
        },
      }],
    };
  },
};
