import {AsyncLocalStorage} from 'node:async_hooks';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
import {defineContract} from '@victframework/sdk';
import {OFFLINE_MODEL_ID,OFFLINE_MODEL_PROVIDER} from '@victframework/mastra';
import type {NativeActionReceipt} from '@victframework/application';
import type {TrustedWorkspaceExtension,ExtensionActivation} from '../../../src/extensions/ui-contract.ts';
import type {NativeWorkspaceChatTool} from '../../../src/host/native-fixture.ts';

export const extensionId='tori.write-proof';
export const action=extensionId+'.record',capability=action+'.effect';
export const permission='artifact.write-proof.write';
export const note='A lantern lights an empty pier.';
export const prompt='Review this fictional scene: a lantern lights an empty pier. Let me choose the direction.';
const revision='1';
const invalid={ok:false,issues:[{code:'invalid_type',path:'$',message:'Outside the synthetic fixture contract'}]} as const;
const exact=(v:unknown,k:string)=>v&&typeof v==='object'&&
  Object.keys(v).length===1&&Object.hasOwn(v,k)?(v as Record<string,unknown>)[k]:undefined;
export const input=defineContract<{note:string}>({
  id:action+'.input',revision,expected:'The predeclared fictional note',
  descriptiveJsonSchema:{type:'object',properties:{note:{type:'string'}},required:['note'],additionalProperties:false},
  parse(v){return exact(v,'note')===note?{ok:true,value:{note}}:invalid;},
});
const output=defineContract<{written:true}>({
  id:action+'.result',revision,expected:'The acknowledged scoped fictional write',
  parse(v){return exact(v,'written')===true?{ok:true,value:{written:true}}:invalid;},
});
const denial={ok:false,code:'TORI_CHAT_WRITE_FIXTURE_DENIED',message:'Write proof denied.'} as const;
type Subject=Parameters<NativeWorkspaceChatTool['invoke']>[0];
type Scope=Readonly<{subject:Subject;activation:ExtensionActivation}>;
const epochOf=(v:ExtensionActivation)=>JSON.stringify([v.releaseVersion,v.selectionOccurrence,v.epoch]);

export function createWriteProof(options:Readonly<{
  onReceipt?:(value:NativeActionReceipt)=>void;beforeCommit?:(signal:AbortSignal)=>Promise<void>|void;
  onReplay?:(newRows:number)=>void;onDirectDenial?:(code:string)=>void;
  pinRevision?:string;
}>={}):TrustedWorkspaceExtension{
  return {
    directory:fileURLToPath(new URL('./',import.meta.url)),
    implementationDigest:'sha256:'+createHash('sha256').update(readFileSync(new URL(import.meta.url))).digest('hex'),
    title:'Synthetic Chat Write Proof',description:'A protected fictional draft write. Never saves owner data.',
    open(host){
      const db=new DatabaseSync(join(host.directory,'chat-write-proof.sqlite'));
      db.exec(`CREATE TABLE IF NOT EXISTS artifact (
        idempotencyKey TEXT PRIMARY KEY, invocation TEXT NOT NULL, approval TEXT NOT NULL, workspace TEXT NOT NULL,
        session TEXT NOT NULL, release TEXT NOT NULL, occurrence INTEGER NOT NULL, activation TEXT NOT NULL, note TEXT NOT NULL
      )`);
      const scopes=new AsyncLocalStorage<Scope>();
      const capture=()=>host.lifecycle.capture(extensionId);
      async function allowed(scope:Scope){
        const {subject:s,activation}=scope;
        if(scopes.getStore()!==scope||!s.write||!s.signal||s.signal.aborted||
          s.epoch!==epochOf(activation)||!await host.lifecycle.authorizes(activation))return false;
        const session=await host.authorizeSession(s.actorId,s.workspaceId,s.sessionId);
        return session?.threadId===s.threadId&&await s.write.authorizes()&&
          !s.signal.aborted&&host.lifecycle.isCurrent(activation);
      }
      const tool:NativeWorkspaceChatTool={
        actionId:action,description:'Save the predeclared fictional scene note.',input,
        write:{capabilityId:capability,capabilityRevision:options.pinRevision??revision,permissions:[permission],output},
        modelRouteSupported:r=>r.providerId===OFFLINE_MODEL_PROVIDER&&r.modelId===OFFLINE_MODEL_ID&&r.routeId==='stage02-generated-preview',
        admissionEpoch(){const a=capture();return a&&epochOf(a);},
        async eligible(s){
          const a=capture();
          return !!a&&s.actorId===host.ownerActorId&&s.workspaceId===host.workspaceId&&s.profileId==='tori'&&
            s.releaseVersion===a.releaseVersion&&s.selectionRevision===a.selectionOccurrence&&await host.lifecycle.authorizes(a);
        },
        async invoke(subject,value){
          const activation=capture(),mount=host.current(),parsed=input.parse(value);
          if(!activation||!mount||!subject.write||!parsed.ok||!await this.eligible(subject))return denial;
          const request={actionId:action,generation:mount.generation,input:parsed.value};
          const scope=Object.freeze({subject,activation});
          // Direct spoof through native dispatch lacks this extension's issued scope object.
          const refused=await mount.host.dispatch(request,{...scope});
          if(refused.ok)throw Error('Unbound native dispatch reached the write');
          options.onDirectDenial?.(refused.code);
          const result=await scopes.run(scope,()=>mount.host.dispatch(request,scope));
          if(result.ok&&result.receipt)options.onReceipt?.(result.receipt);
          return result;
        },
      };
      return {
        documents:[],surfaces:[],chatTools:[tool],contracts:[input,output],compilerContracts:[input,output].map(({id,revision})=>({id,revision})),
        capabilities:[{id:capability,revision,input,output,effect:'write',permissions:[permission],idempotency:'keyed',async invoke(value){
          const scope=scopes.getStore(),s=scope?.subject,decision=s?.write;
          if(!scope||!s||!s.signal||!decision||value.note!==note||!await allowed(scope))throw Error('Write denied');
          await options.beforeCommit?.(s.signal);
          if(!await allowed(scope)||s.signal.aborted||!host.lifecycle.isCurrent(scope.activation))throw Error('Write revoked');
          // No yielding between the final local fence and the durable transaction.
          // Record + provenance are one row, and the native logical key may commit once.
          const insert=db.prepare('INSERT INTO artifact VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(idempotencyKey) DO NOTHING');
          const row=[decision.idempotencyKey,decision.invocationId,decision.approvalId,s.workspaceId,
            s.sessionId,s.releaseVersion,s.selectionRevision,decision.workflowActivationVersion,value.note] as const;
          db.exec('BEGIN IMMEDIATE');
          try{
            insert.run(...row);
            const replay=insert.run(...row);
            const saved=db.prepare('SELECT * FROM artifact WHERE idempotencyKey=?').get(decision.idempotencyKey);
            if(!saved||JSON.stringify(Object.values(saved))!==JSON.stringify(row))throw Error('Write identity conflict');
            db.exec('COMMIT');
            options.onReplay?.(Number(replay.changes));
          }catch(error){
            if(db.isTransaction)db.exec('ROLLBACK');
            throw error;
          }
          return {written:true};
        }}],
        async authorizeDispatch(args){
          const scope=scopes.getStore(),mount=host.current();
          if(!scope||args.context!==scope||!mount||args.request.actionId!==action||args.request.generation!==mount.generation||
            args.releaseVersion!==scope.activation.releaseVersion||args.selectionRevision!==scope.activation.selectionOccurrence||
            !input.parse(args.request.input).ok||!await allowed(scope))return;
          return {actor:scope.subject.actorId,permissions:[permission]};
        },
        close(){db.close();},
      };
    },
  };
}
