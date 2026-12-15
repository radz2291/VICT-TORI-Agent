import {createConversationDocumentsPort} from './conversation-documents-port';
import {createConversationImagesPort} from './conversation-images-port.ts';
import {createToolSettingsPort} from './tool-settings-port.ts';
import {createSkillInventoryPort} from './skill-inventory-port.ts';
import {createConversationFilesPort} from './conversation-files-port.ts';
import {createWorkingMemoryPort} from './working-memory-port.ts';
import {createStage02HttpPort} from './stage02-port.ts';
import type { InlineVersionCommand } from './inline-version-port.ts';
import { archivedDeleteEndpoint,type ArchivedDeleteRequest,type ArchivedDeleteResult,type ArchivedDeleteSelection } from './archived-delete-port.ts';
import type { ChatMetadataMutation } from '../workspace/store';
import { createAgentManagementPort } from './agent-management-port.ts';
import { createProviderConnectionsPort } from './provider-connections-port.ts';
import type { NativeConversationRequest, TurnSendRequest, WorkspacePort, WorkspaceView } from './port';
import { createInstructionsPort } from './instructions-port.ts';
import { parseBrowserReasoning } from './reasoning-view.ts';
import type { BrowserReasoningFrame } from '../host/reasoning-browser-bridge.ts';

const endpoint = '/api/workspace';
type ChatCardAnswerAction = {action:'chat-extension-answer';sessionId:string;answer:import('../host/chat-extension-cards').ChatExtensionAnswer};
type Action = ChatCardAnswerAction | ({action:'inline-version'} & InlineVersionCommand) | ({action:'manage-conversation'} & ChatMetadataMutation) | {action:'create-conversation'} | { action: 'select-model'; modelId: string; settingsRevision: number } |
  { action: 'select-conversation-model'; sessionId:string;id:string|null;settingsRevision:number;projectionRevision:number } |
  { action: 'select-session'; id: string } |
  { action: 'select-agent'; id: string;sessionId?:string;responderRevision?:number } |
  ({ action: 'send'; text: string } & Partial<TurnSendRequest>) | { action: 'stop' } | ({ action: 'native-conversation' } & NativeConversationRequest & Partial<import('../host/file-attachment-admission').ConversationFileSend>);
export class WorkspaceDisconnected extends Error {
  constructor() { super('Workspace not connected'); this.name = 'WorkspaceDisconnected'; }
}

/** Same-origin local host transport. Session credentials stay in the host's HttpOnly cookie. */
class WorkspaceRequestTooLarge extends Error {}
class WorkspaceModelChoiceUnavailable extends Error {}

export function createHttpWorkspacePort(): WorkspacePort {
  const listeners = new Set<(view: WorkspaceView) => void>();
  const disconnected = new Set<() => void>();
  const reasoningListeners = new Set<(frame:BrowserReasoningFrame|null)=>void>();
  let events: EventSource | undefined;
  let checking = false;
  const disconnect = () => {
    events?.close();
    events = undefined;
    for (const notify of disconnected) notify();
  };
  const publish = (view: WorkspaceView) => {
    for (const notify of listeners) notify(view);
  };
  const read = async (action?: Action): Promise<WorkspaceView> => {
    const response = await fetch(endpoint, {
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      ...(action ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(action) } : {}),
    });
    if (response.status === 401) { disconnect(); throw new WorkspaceDisconnected(); }
    if (response.status===413) throw new WorkspaceRequestTooLarge();
    if (response.status===409 && action?.action==='native-conversation' && action.actionId==='tori.conversation.send' && action.modelChoice) {
      const rejected = await response.json() as {error?:string};
      if(rejected.error==='MODEL_CHOICE_UNAVAILABLE') throw new WorkspaceModelChoiceUnavailable();
    }
    if (!response.ok) throw new Error('Workspace request rejected');
    return await response.json() as WorkspaceView;
  };
  const mutate = async (action: Action): Promise<void> => publish(await read(action));
  const startEvents = () => {
    if (events) return;
    const source = new EventSource(endpoint + '/events');
    events = source;
    source.addEventListener('workspace', (event: MessageEvent<string>) => {
      if (source !== events) return;
      try { publish(JSON.parse(event.data) as WorkspaceView); } catch { /* Wait for a valid snapshot. */ }
    });
    source.addEventListener('reasoning',(event:MessageEvent<string>)=>{
      if(source!==events)return;
      const frame=parseBrowserReasoning(event.data);
      if(frame)for(const notify of reasoningListeners)notify(frame);
    });
    source.onerror = () => {
      if (source !== events) return;
      for(const notify of reasoningListeners)notify(null);
      if (checking) return;
      // EventSource does not expose HTTP status; confirm a lost session with the exact GET.
      checking = true;
      void read().then(view => { if (source === events) publish(view); }, () => {
        // A temporary failure is not an authentication failure. EventSource may reconnect.
      }).finally(() => { checking = false; });
    };
  };
  async function archiveDeleteRequest(input?:ArchivedDeleteRequest) {
    const response=await fetch(archivedDeleteEndpoint,{credentials:'same-origin',cache:'no-store',redirect:'error',
      ...(input?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)}:{})});
    if(response.status===401){disconnect();throw new WorkspaceDisconnected();}
    if(response.status===404&&!input)return {eligible:[]};
    if(!response.ok)throw new Error('Chat deletion request rejected');
    return await response.json();
  }
  return {
    stage02:createStage02HttpPort(disconnect),
    archivedDeletion:{
      async eligible(){return (await archiveDeleteRequest() as {eligible:readonly ArchivedDeleteSelection[]}).eligible;},
      async request(input){
        const outcome=await archiveDeleteRequest(input) as ArchivedDeleteResult;
        if(outcome.status==='deleted'||outcome.status==='deleting')await read().then(publish,()=>undefined);
        return outcome;
      },
    },
    agentManagement: createAgentManagementPort(disconnect),
    workingMemory: createWorkingMemoryPort(disconnect),
    toolSettings: createToolSettingsPort(disconnect),
    skillInventory: createSkillInventoryPort(disconnect),
    conversationDocuments:createConversationDocumentsPort(disconnect),
    conversationImages:createConversationImagesPort(disconnect),
    conversationFiles: createConversationFilesPort(disconnect),
    instructions: createInstructionsPort(disconnect),
    agentInstructions: profileId=>createInstructionsPort(disconnect,profileId),
    providerConnections: createProviderConnectionsPort(disconnect),
    read: () => read(),
    inlineVersion:input=>mutate({action:'inline-version',...input}),
    async chatExtensionAnswer(request){
      try{await mutate({action:'chat-extension-answer',...request});return true;}
      catch{return false;}
    },
    subscribe(onView, onDisconnected, onReasoning) {
      listeners.add(onView);
      if(onReasoning)reasoningListeners.add(onReasoning);
      if (onDisconnected) disconnected.add(onDisconnected);
      startEvents();
      return () => {
        listeners.delete(onView);
        if(onReasoning)reasoningListeners.delete(onReasoning);
        if (onDisconnected) disconnected.delete(onDisconnected);
        if (!listeners.size) { events?.close(); events = undefined; }
      };
    },
    selectSession: id => mutate({ action: 'select-session', id }),
    createConversation:()=>mutate({action:'create-conversation'}),
    manageConversation:command=>mutate({action:'manage-conversation',...command}),
    selectAgent: (id,context) => mutate({ action: 'select-agent', id, ...context }),
    selectModel: (modelId, settingsRevision) => mutate({ action: 'select-model', modelId, settingsRevision }),
    selectConversationModel: input=>mutate({action:'select-conversation-model',...input}),
    send: (text,request) => mutate({ action: 'send', text, ...request }),
    stop: () => mutate({ action: 'stop' }),
    async dispatchNativeConversation(request) {
      try {
        if(request.actionId==='tori.conversation.send'&&request.fileSend){
          const {fileSend,...intent}=request;
          await mutate({action:'native-conversation',...intent,...fileSend});
        }else await mutate({ action: 'native-conversation', ...request });
        return { ok: true };
      } catch(error) {
        if(error instanceof WorkspaceRequestTooLarge)return {ok:false,code:'BODY_TOO_LARGE'};
        if(error instanceof WorkspaceModelChoiceUnavailable)return {ok:false,code:'MODEL_CHOICE_UNAVAILABLE'};
        throw error;
      }
    },
  };
}
