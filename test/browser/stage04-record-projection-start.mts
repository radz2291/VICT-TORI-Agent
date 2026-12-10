import {mkdtempSync,readFileSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {createHash,randomBytes} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {startStage02Preview} from '../../src/host/stage02-preview.ts';
import {formExtension} from '../fixtures/stage04-form-proof/adapter.ts';
import type {TrustedWorkspaceExtension} from '../../src/extensions/ui-contract.ts';

const projectionProof:TrustedWorkspaceExtension={
  ...formExtension,
  implementationDigest:'sha256:'+createHash('sha256').update(formExtension.implementationDigest).update(readFileSync(new URL(import.meta.url))).digest('hex'),
  async open(host){
    const native=await formExtension.open(host);
    const db=new DatabaseSync(join(host.directory,'native-form-proof.sqlite'),{readOnly:true});
    const page=db.prepare('SELECT rowid, day, note FROM practice WHERE workspace=? AND rowid < ? ORDER BY rowid DESC LIMIT 2');
    const first=db.prepare('SELECT rowid, day, note FROM practice WHERE workspace=? ORDER BY rowid DESC LIMIT 2');
    return {...native,surfaces:native.surfaces.map(surface=>!surface.nativeForm?surface:{...surface,nativeForm:{
      ...surface.nativeForm,
      async readProjection({activation,sessionId,cursor}){
        if(!await host.lifecycle.authorizes(activation)||
           !await host.authorizeSession(host.ownerActorId,host.workspaceId,sessionId)||!host.lifecycle.isCurrent(activation))return;
        const index=cursor===undefined?undefined:Number(cursor);
        if(cursor!==undefined&&(!/^[1-9]\d*$/.test(cursor)||!Number.isSafeInteger(index)))return;
        const rows=(index===undefined?first.all(host.workspaceId):page.all(host.workspaceId,index)) as {rowid:number;day:string;note:string}[];
        return {
          columns:[{key:'day',label:'Date'},{key:'note',label:'Note'}],
          rows:rows.slice(0,1).map(({rowid,day,note})=>({id:String(rowid),fields:{day,note}})),
          nextCursor:rows.length===2?String(rows[0]!.rowid):null,groupBy:'day',
        };
      },
    }}),async close(){db.close();await native.close?.();}};
  },
};
if(!process.argv[2])throw Error('Provide the compiled preview asset directory.');
const directory=mkdtempSync(join(tmpdir(),'tori-stage04-projection-'));
try{
  const app=await startStage02Preview({directory,assetsDir:resolve(process.argv[2]),vaultKey:randomBytes(32),workspaceExtensions:[projectionProof]});
  async function close(){try{await app.close();}finally{await rm(directory,{recursive:true,force:true,maxRetries:8,retryDelay:75});}}
  process.once('SIGTERM',()=>void close());process.once('SIGINT',()=>void close());
  process.stdout.write(JSON.stringify({bootstrap:app.server.bootstrapUrl})+'\n');
}catch(error){await rm(directory,{recursive:true,force:true});throw error;}
