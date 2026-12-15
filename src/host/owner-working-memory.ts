import {createHash, randomUUID} from 'node:crypto';
import {MemoryLibSQL} from '@mastra/libsql';

export type OwnerWorkingMemoryScope = Readonly<{
  workspaceId: string;
  ownerId: string;
  agentId: string;
  conversationId: string;
}>;

export type OwnerWorkingMemoryView = Readonly<{text: string | null; revision: string}>;
export type OwnerWorkingMemoryChange =
  | Readonly<{action: 'replace'; revision: string; text: string}>
  | Readonly<{action: 'delete'; revision: string}>;

export class OwnerWorkingMemoryError extends Error {
  readonly code: 'unavailable' | 'conflict' | 'invalid';
  constructor(code: OwnerWorkingMemoryError['code']) {
    super(code === 'conflict' ? 'Working memory changed. Inspect it before retrying.' :
      code === 'invalid' ? 'Invalid working-memory change.' : 'Working memory is unavailable.');
    this.name = 'OwnerWorkingMemoryError';
    this.code = code;
  }
}

const bindingKey = 'toriOwnerWorkingMemoryBindingV1';
const nonceKey = 'toriOwnerWorkingMemoryRevisionV1';
const enabledKey = 'toriOwnerWorkingMemoryEnabledV1';
const sha = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const unavailable = () => new OwnerWorkingMemoryError('unavailable');

// Internal persistence identity, NOT authority. Only accept IDs resolved by the
// owner-authenticated host from its actual workspace/profile/conversation.
export function ownerWorkingMemoryBinding(scope: OwnerWorkingMemoryScope) {
  const ids = [scope.workspaceId, scope.ownerId, scope.agentId, scope.conversationId];
  if (ids.some(id => typeof id !== 'string' || id.trim() === '')) throw unavailable();
  const digest = sha(['tori-owner-working-memory-v1', ...ids]);
  return Object.freeze({
    threadId: 'tori-owner-wm-' + digest,
    resourceId: 'tori-owner-wm-resource-' + digest,
    metadata: Object.freeze({[bindingKey]: digest}),
  });
}

type NativeThread = NonNullable<Awaited<ReturnType<MemoryLibSQL['getThreadById']>>>;

// Opens one pre-provisioned, dedicated Mastra thread. The trusted caller must verify
// current owner/agent/conversation and opt-in on each request and prevent any other
// writer using this reserved scope. This does not provision, model-load, or grant it.
export function createOwnerWorkingMemory(store: MemoryLibSQL, scope: OwnerWorkingMemoryScope) {
  if (!(store instanceof MemoryLibSQL)) throw unavailable();
  const {threadId, resourceId, metadata: marker} = ownerWorkingMemoryBinding(scope);

  function view(thread: NativeThread | null): OwnerWorkingMemoryView {
    const metadata = thread?.metadata;
    if (!thread || thread.id !== threadId || thread.resourceId !== resourceId ||
        !metadata || metadata[bindingKey] !== marker[bindingKey] || metadata[enabledKey] !== undefined) throw unavailable();
    const value = metadata.workingMemory;
    const nonce = metadata[nonceKey];
    if ((value !== undefined && (typeof value !== 'string' || value.length === 0)) ||
        (nonce !== undefined && (typeof nonce !== 'string' || !nonce)) ||
        (value !== undefined && nonce === undefined)) throw unavailable();
    const text = typeof value === 'string' ? value : null;
    // Opaque scope-bound token also changes if stored text changes outside this port.
    return Object.freeze({text, revision: sha(['tori-owner-working-memory-revision-v1', threadId, nonce ?? null, text])});
  }

  return Object.freeze({
    async inspect(): Promise<OwnerWorkingMemoryView> {
      return view(await store.getThreadById({threadId, resourceId}));
    },
    async change(change: OwnerWorkingMemoryChange): Promise<OwnerWorkingMemoryView> {
      if (!change || typeof change.revision !== 'string' || !/^[0-9a-f]{64}$/.test(change.revision) ||
          (change.action !== 'delete' && (change.action !== 'replace' || typeof change.text !== 'string' ||
            change.text.length === 0))) throw new OwnerWorkingMemoryError('invalid');
      const expected = change.revision;
      const text = change.action === 'replace' ? change.text : undefined;
      const nonce = randomUUID();
      // This callback checks the scope and CAS under the same native write lock
      // that patches the thread. Never implement this as getWorkingMemory()+updateWorkingMemory().
      const updated = await store.updateThreadMetadata({
        id: threadId, resourceId,
        update(thread) {
          const current = view(thread);
          if (current.revision !== expected) throw new OwnerWorkingMemoryError('conflict');
          // JSON persistence drops undefined, so delete removes the native key;
          // only a new revision nonce remains, preventing delete/recreate ABA.
          return {workingMemory: text, [nonceKey]: nonce};
        },
      });
      return view(updated);
    },
  });
}

export type OwnerWorkingMemoryControlView = OwnerWorkingMemoryView & Readonly<{
  enabled: boolean;
  hasStoredText: boolean;
}>;
export type OwnerWorkingMemoryControlChange = OwnerWorkingMemoryChange |
  Readonly<{action:'set-enabled'; revision:string; enabled:boolean}>;

// One ordinary-host lease per workspace is an integration prerequisite: the
// public native saveThread primitive is not create-if-absent. Serialize each
// reserved identity across controller instances, including their first check.
const scopeQueue = new Map<string,Promise<void>>();
async function serializedScope<T>(key: string, operation: () => Promise<T>): Promise<T> {
  const before = scopeQueue.get(key);
  let unblock!: () => void;
  const held = new Promise<void>(resolve => {unblock=resolve;});
  scopeQueue.set(key,held);
  try {
    if(before) await before;
    return await operation();
  } finally {
    if(scopeQueue.get(key)===held) scopeQueue.delete(key);
    unblock();
  }
}

// The host must resolve a trusted current owner/workspace/built-in agent and
// visible conversation on each request, and keep this synchronous guard valid
// throughout the await chain. Nothing here admits model access or text egress.
export function createOwnerWorkingMemoryController(
  store: MemoryLibSQL,
  scope: OwnerWorkingMemoryScope,
  authority: Readonly<{stillCurrent:()=>boolean}>,
) {
  if (!(store instanceof MemoryLibSQL) ||
      (scope.agentId!=='tori'&&scope.agentId!=='tori.reviewer')) throw unavailable();
  const requireCurrent = () => {if(authority.stillCurrent()!==true)throw unavailable();};
  const {threadId,resourceId,metadata:marker}=ownerWorkingMemoryBinding(scope);
  const revision=(enabled:boolean,nonce:string|null,text:string|null)=>
    sha(['tori-owner-wm-control-v1',threadId,enabled,nonce,text]);
  function state(thread: NativeThread | null): OwnerWorkingMemoryControlView {
    if(!thread)return Object.freeze({enabled:false,text:null,hasStoredText:false,revision:revision(false,null,null)});
    const {metadata}=thread;
    if(thread.id!==threadId||thread.resourceId!==resourceId||!metadata||metadata[bindingKey]!==marker[bindingKey])
      throw unavailable();
    const enabled=metadata[enabledKey], nonce=metadata[nonceKey], text=metadata.workingMemory;
    if(typeof enabled!=='boolean'||(nonce!==undefined&&(typeof nonce!=='string'||!nonce))||
      (text!==undefined&&(typeof text!=='string'||text.length===0))||((enabled||text!==undefined)&&nonce===undefined))
      throw unavailable();
    return Object.freeze({enabled,text:enabled&&typeof text==='string'?text:null,
      hasStoredText:typeof text==='string', revision:revision(enabled,nonce??null,text??null)});
  }

  return Object.freeze({
    async inspect(): Promise<OwnerWorkingMemoryControlView> {
      return serializedScope(threadId,async()=>{
        requireCurrent();
        // Read by reserved ID to distinguish absence from a mismatched resource;
        // state() verifies both IDs and marker before any projection is returned.
        const stored=await store.getThreadById({threadId});
        requireCurrent();
        return state(stored);
      });
    },
    async change(change: OwnerWorkingMemoryControlChange): Promise<OwnerWorkingMemoryControlView> {
      if(!change||typeof change.revision!=='string'||!/^[0-9a-f]{64}$/.test(change.revision))throw new OwnerWorkingMemoryError('invalid');
      const expected=change.revision;
      let intent:{action:'set-enabled';enabled:boolean}|{action:'replace';text:string}|{action:'delete'};
      if(change.action==='set-enabled'&&typeof change.enabled==='boolean')intent={action:'set-enabled',enabled:change.enabled};
      else if(change.action==='replace'&&typeof change.text==='string'&&change.text.length)intent={action:'replace',text:change.text};
      else if(change.action==='delete')intent={action:'delete'};
      else throw new OwnerWorkingMemoryError('invalid');
      return serializedScope(threadId,async()=>{
        requireCurrent();
        let stored=await store.getThreadById({threadId});
        requireCurrent();
        const before=state(stored);
        if(before.revision!==expected)throw new OwnerWorkingMemoryError('conflict');
        if(intent.action==='replace'&&!before.enabled)throw unavailable();
        if(!stored){
          if(intent.action!=='set-enabled'||!intent.enabled)return before;
          const now=new Date();
          // No text or active bit is written during provisioning. Even if
          // authorization changes during this native call, the row is inert.
          await store.saveThread({thread:{id:threadId,resourceId,title:'Tori working memory',
            metadata:{...marker,[enabledKey]:false},createdAt:now,updatedAt:now}});
          requireCurrent();
        }
        const nonce=randomUUID();
        stored=await store.updateThreadMetadata({id:threadId,resourceId,update(thread){
          requireCurrent();
          const current=state(thread);
          if(current.revision!==expected)throw new OwnerWorkingMemoryError('conflict');
          switch(intent.action){
            case 'set-enabled':
              if(current.enabled===intent.enabled)return;
              return {[enabledKey]:intent.enabled,[nonceKey]:nonce};
            case 'replace':
              if(!current.enabled)throw unavailable();
              return {workingMemory:intent.text,[nonceKey]:nonce};
            case 'delete':
              if(!current.hasStoredText)return;
              return {workingMemory:undefined,[nonceKey]:nonce};
          }
        }});
        // Do not project the callback's result to a session that has since
        // become stale. A write already admitted/committed is not rolled back.
        requireCurrent();
        if(!stored)throw unavailable();
        return state(stored);
      });
    },
  });
}
