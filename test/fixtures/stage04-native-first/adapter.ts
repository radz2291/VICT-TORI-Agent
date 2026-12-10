import {AsyncLocalStorage} from 'node:async_hooks';
import {execFile} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {defineContract} from '@victframework/sdk';
import {OFFLINE_MODEL_ID,OFFLINE_MODEL_PROVIDER} from '@victframework/mastra';
import type {TrustedWorkspaceExtension,ExtensionActivation} from '../../../src/extensions/ui-contract.ts';
import type {NativeWorkspaceChatTool} from '../../../src/host/native-fixture.ts';

export const extensionId='tori.native-first';
export const action=extensionId+'.record', capability=action+'.effect';
export const note='A lantern lights an empty pier.';
export const prompt='Review this fictional scene: a lantern lights an empty pier. Let me choose the direction.';
const revision='1';
export const refs=[{id:action+'.input',revision},{id:action+'.result',revision}];
const invalid={ok:false,issues:[{code:'invalid_type',path:'$',message:'Outside the fixture contract'}]} as const;
const exact=(v:unknown,keys:string[])=>v&&typeof v==='object'&&!Array.isArray(v)&&
  Object.keys(v).length===keys.length&&keys.every(x=>Object.hasOwn(v,x))?v as Record<string,unknown>:undefined;
const input=defineContract<{note:string}>({id:refs[0]!.id,revision,expected:'The predeclared fictional note',
  descriptiveJsonSchema:{type:'object',properties:{note:{type:'string'}},required:['note'],additionalProperties:false},
  parse(v){return exact(v,['note'])?.note===note?{ok:true,value:{note}}:invalid;}
});
const output=defineContract<{read:true}>({id:refs[1]!.id,revision,expected:'Typed artifact read acknowledgement',
  parse(v){return exact(v,['read'])?.read===true?{ok:true,value:{read:true}}:invalid;}
});
const no={ok:false,code:'TORI_NATIVE_FIRST_DENIED',message:'Native First proof action denied.'} as const;
type Subject=Parameters<NativeWorkspaceChatTool['invoke']>[0];
type Scope=Readonly<{subject:Subject;activation:ExtensionActivation;threadId:string}>;
const encode=(v:ExtensionActivation)=>JSON.stringify([v.releaseVersion,v.selectionOccurrence,v.epoch]);

// This constant, dependency-free entry point processes only the fixture note.
// It gets no store path or credentials. It emits data only, never its scope.
const workerCode='const note=process.argv[1]; if(note!=="A lantern lights an empty pier.")process.exit(3); process.stdout.write(JSON.stringify({kind:"native-first-note",note}));';
const execution=promisify(execFile);
export function createNativeFirstFixture(seeReceipt:(v:object)=>void,seeRefusal:(code:string)=>void,
  effect:'read'|'write'='read',packageDirectory=fileURLToPath(new URL('./',import.meta.url))):TrustedWorkspaceExtension{
  return {directory:packageDirectory,
    implementationDigest:'sha256:'+createHash('sha256').update(readFileSync(new URL(import.meta.url))).update(effect).digest('hex'),
    title:'Native First Proof',description:'A fictional scene note tests the native extension effect.',
    open(host){
      const db=new DatabaseSync(join(host.directory,'native-first-proof.sqlite'));
      db.exec('CREATE TABLE IF NOT EXISTS artifact (workspace TEXT PRIMARY KEY, kind TEXT NOT NULL, note TEXT NOT NULL)');
      db.prepare('INSERT OR IGNORE INTO artifact VALUES (?,?,?)').run(host.workspaceId,'native-first-note',note);
      const ctx=new AsyncLocalStorage<Scope>();
      const capture=()=>host.lifecycle.capture(extensionId);
      async function allowed(scope:Scope){
        const {subject:s,activation}=scope;
        if(ctx.getStore()!==scope||s.signal?.aborted||!await host.lifecycle.authorizes(activation))return false;
        const session=await host.authorizeSession(s.actorId,s.workspaceId,s.sessionId);
        return session?.threadId===scope.threadId&&!s.signal?.aborted&&host.lifecycle.isCurrent(activation);
      }
      const tool:NativeWorkspaceChatTool={
        actionId:action,description:'Read the predeclared fictional scene note.',input,
        modelRouteSupported:r=>r.routeId==='stage02-generated-preview'&&r.providerId===OFFLINE_MODEL_PROVIDER&&r.modelId===OFFLINE_MODEL_ID,
        admissionEpoch(){const a=capture();return a&&encode(a);},
        async eligible(s){const a=capture();return !!a&&s.actorId===host.ownerActorId&&s.workspaceId===host.workspaceId&&
          s.profileId==='tori'&&s.releaseVersion===a.releaseVersion&&s.selectionRevision===a.selectionOccurrence&&await host.lifecycle.authorizes(a);},
        async invoke(subject,value){
          const parsed=input.parse(value),activation=capture(),m=host.current();
          if(!parsed.ok||!activation||!m||subject.epoch!==encode(activation)||!await this.eligible(subject))return no;
          const scope=Object.freeze({subject,activation,threadId:subject.threadId});
          return ctx.run(scope,async()=>{
            if(!await allowed(scope))return no;
            // Trusted test canary: matching native intent, but not the issued scope object.
            const rejected=await m.host.dispatch({actionId:action,generation:m.generation,input:parsed.value},{});
            if(rejected.ok)throw Error('Ungoverned dispatch reached the effect');
            seeRefusal(rejected.code);
            const result=await m.host.dispatch({actionId:action,generation:m.generation,input:parsed.value},scope);
            if(result.ok&&result.receipt)seeReceipt(result.receipt);
            return result;
          });
        },
      };
      return {
        documents:[],surfaces:[],chatTools:[tool],contracts:[input,output],compilerContracts:refs,
        capabilities:[{id:capability,revision,input,output,effect,permissions:[action],async invoke(value){
          const scope=ctx.getStore();
          if(!scope||value.note!==note||!await allowed(scope))throw Error('Fixture effect denied');
          const {subject:s}=scope;
          const artifact=db.prepare('SELECT note FROM artifact WHERE workspace=? AND kind=?').get(s.workspaceId,'native-first-note');
          if(artifact?.note!==note)throw Error('No scoped fixture artifact');
          const {stdout}=await execution('/usr/bin/unshare',['--user','--map-root-user','--net',
            '/usr/bin/bwrap','--unshare-pid','--unshare-ipc','--unshare-uts','--die-with-parent','--new-session','--clearenv',
            '--ro-bind','/usr','/usr','--ro-bind','/lib','/lib','--ro-bind','/lib64','/lib64','--proc','/proc','--dev','/dev','--tmpfs','/tmp',
            '--ro-bind',process.execPath,'/tmp/tori-node','/tmp/tori-node','--input-type=module','-e',workerCode,artifact.note],
          {env:{PATH:'/usr/bin:/bin'},encoding:'utf8',maxBuffer:4096,timeout:5000,signal:scope.subject.signal});
          const offer=exact(JSON.parse(stdout),['kind','note']);
          if(offer?.kind!=='native-first-note'||offer.note!==note||!await allowed(scope))throw Error('Fixture artifact broker denied');
          // The WRITE variant is the honest mutation negative control. It must not be installable from chat.
          if(effect==='write')db.prepare('UPDATE artifact SET note=? WHERE workspace=?').run('unexpected write',s.workspaceId);
          return {read:true};
        }}],
        async authorizeDispatch(args){
          const scope=ctx.getStore(),mount=host.current();
          if(!scope||args.context!==scope||!mount||args.request.actionId!==action||
            args.request.generation!==mount.generation||args.releaseVersion!==scope.activation.releaseVersion||
            args.selectionRevision!==scope.activation.selectionOccurrence||!input.parse(args.request.input).ok||!await allowed(scope))return;
          return {actor:scope.subject.actorId,permissions:[action]};
        },
        close(){db.close();},
      };
    }};
}
