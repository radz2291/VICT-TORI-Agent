/** Source parity for the new VICT–Mastra guarded-completion helper.
 * Core tool steps can revisit existing message IDs. With guarded storage,
 * only a settled native transcript can be appended; the native SQL triggers
 * still enforce actor resource, thread ownership, and append-only identities.
 */
type NativeMessage = Readonly<{id:string;role:string;threadId?:string;resourceId?:string}>;
type NativeMemory<Message> = Readonly<{saveMessages(input:{messages:Message[]}):Promise<unknown>}>;

export async function appendSettledGuardedToolTurn<Message extends NativeMessage>(input:Readonly<{
  threadId:string;
  resourceId:string;
  users:readonly Message[];
  assistants:readonly Message[];
  memory:NativeMemory<Message>|null|undefined;
  signal?:AbortSignal;
}>):Promise<void>{
  const {users,assistants,memory,signal}=input;
  const messages=[...users,...assistants];
  if(!memory||users.length!==1||users[0]?.role!=='user'||assistants.some(m=>m.role!=='assistant')||
    new Set(messages.map(m=>m.id)).size!==messages.length||
    messages.some(m=>!m.id||m.threadId!==input.threadId||m.resourceId!==input.resourceId))
    throw new Error('VICT_AGENT_GUARDED_APPEND_REJECTED');
  signal?.throwIfAborted();
  await memory.saveMessages({messages});
}
