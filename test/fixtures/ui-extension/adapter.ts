import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import type {TrustedWorkspaceExtension} from '../../../src/extensions/ui-contract.ts';

export const uiProofSurfaceId='tori.ui-proof.workspace';
export const uiProofDocumentId='tori.ui-proof.panel';
export const uiProofTitle='UI extension proof';

/** Linked only by the isolated tests, never the normal app/catalog. */
export const uiProofExtension:TrustedWorkspaceExtension={
  directory:fileURLToPath(new URL('./',import.meta.url)),
  implementationDigest:'sha256:'+createHash('sha256').update(readFileSync(new URL(import.meta.url))).digest('hex'),
  title:uiProofTitle,
  description:'No-effect fixture for the shared UI contribution boundary.',
  open(host){
    return {
      documents:[{module:'declarations/panel.yaml',id:uiProofDocumentId,revision:'1'}],
      surfaces:[{
        id:uiProofSurfaceId,revision:'1',title:uiProofTitle,
        async handle(request){
          if(request.tail!==''&&request.tail!=='/')return {status:404,body:{error:'SURFACE_NOT_FOUND'}};
          if(request.method!=='GET')return {status:405,body:{error:'READ_ONLY_SURFACE'}};
          const document=await host.readDocument(uiProofDocumentId,'1');
          return document ? {status:200,body:{document}} : {status:404,body:{error:'DOCUMENT_NOT_SELECTED'}};
        },
      }],
    };
  },
};
