import type { WorkspaceExtensionReference, WorkspaceExtensionSurface } from '../extensions/ui-contract';
import type { ArchivedDeletePort } from './archived-delete-port';
import type { ChatMetadata, ChatMetadataMutation } from '../workspace/store';
import type { ProviderConnectionsPort } from './provider-connections-port';
import type { UiLocalStateDecl, UiRenderPlan } from '@victframework/ui';
import type { BrowserReasoningFrame } from '../host/reasoning-browser-bridge.ts';
import type { InstructionsPort } from './instructions-port';

export interface NativeConversationRelease {
  readonly applicationVersion: string;
  readonly selectionOccurrence: string;
  readonly conversationSourceDigest: string;
}

export interface NativeConversationDocument {
  readonly release: NativeConversationRelease;
  readonly plan: UiRenderPlan;
  readonly localState: Readonly<Record<string, UiLocalStateDecl>>;
}

export type FileAttachmentChoice = Readonly<import('../host/file-attachment-admission').FileAttachmentConsent & {
  sessionId:string; label:string; pngAvailable?:true;
}>;
export type DraftFileAttachment=Readonly<{fileId:string;revision:string;name:string}>;
export type RecordedFileReceipt=Readonly<{turnId:string;files:readonly (DraftFileAttachment&{mediaType?:'image/png'|'application/pdf'})[]}>;

export interface NativeConversationProjection {
  readonly pdfAttachmentChoice?:FileAttachmentChoice;
  readonly fileAttachmentChoice?:FileAttachmentChoice;
  readonly recordedFiles?:Readonly<Record<string,RecordedFileReceipt>>;
  readonly workingMemoryChoice?:Readonly<{sessionId:string;ticket:string;label:string}>;
  readonly inlineVersions?:import('./inline-version-port').InlineVersionView;
  readonly chatExtensionCards?:readonly import('../host/chat-extension-cards').ChatExtensionCardView[];
  readonly release: NativeConversationRelease;
  readonly sessionId: string;
  readonly revision: number;
  readonly activeRunId: string | null;
  /** Authorized public transcript, not raw provider events. */
  readonly transcriptData: string;
  readonly canSend: boolean;
  readonly canChooseModel?: boolean;
  readonly canStop: boolean;
}

export interface NativeConversationView {
  readonly mode: 'required';
  readonly release?: NativeConversationRelease;
  readonly document?: NativeConversationDocument;
  readonly projection?: NativeConversationProjection;
}

export interface OneMessageModelChoice {
  readonly id: string;
  readonly settingsRevision: number;
}

export type NativeConversationRequest = (
  | { readonly actionId: 'tori.conversation.send'; readonly text: string; readonly requestId: string; readonly modelChoice?: OneMessageModelChoice; readonly fileSend?: import('../host/file-attachment-admission').ConversationFileSend; readonly workingMemoryTicket?:string }
  | { readonly actionId: 'tori.conversation.stop'; readonly runId: string }
) & {
  readonly release: NativeConversationRelease;
  readonly sessionId: string;
  readonly projectionRevision: number;
};

export type NativeConversationDispatch = (request: NativeConversationRequest) => Promise<{ readonly ok: boolean; readonly code?: 'BODY_TOO_LARGE' | 'MODEL_CHOICE_UNAVAILABLE' }>;

export interface ModelSelectionView {
  readonly revision: number;
  readonly models: readonly { readonly id: string; readonly title: string }[];
  readonly selectedModelId: string | null;
}

export interface WorkspaceView {
  readonly extensionSurfaces?: readonly WorkspaceExtensionSurface[];
  readonly extensionReferences?: readonly WorkspaceExtensionReference[];
  readonly stage02?:true;
  readonly stage02Epoch?:number;
  readonly archiveDeletionRecovered?:number;
  readonly modelSelection?: ModelSelectionView;
  readonly oneMessageModels?: ModelSelectionView;
  readonly chatManagement?:readonly (ChatMetadata & {readonly busy:boolean})[];
  readonly nativeConversation?: NativeConversationView;
  revision: number;
  qualificationMode?: 'synthetic' | 'chatgpt-plan' | 'development-glm';
  sessions: readonly { id: string; title: string }[];
  agents: readonly { id: string; title: string }[];
  sessionId: string | null;
  agentId: string | null;
  readonly responderRevision?:number;
  /** Presence enables per-conversation model choice; null follows workspace default. */
  readonly conversationModel?:Readonly<{id:string|null}>;
  /** Owner-only diagnostic presentation, excluded from message text, exports and model context. */
  readonly savedThinking?:readonly ({replyId:string}&import('../workspace/thinking-diagnostics.ts').ThinkingDiagnostic)[];
  readonly liveTrace?:{readonly id:string;readonly parts:readonly import('../host/ordered-turn-trace.ts').TracePart[]};
  messages: readonly { id: string; role: 'user' | 'assistant'; text: string; author?: string; replyToRun?: string; recordedFiles?:RecordedFileReceipt; completion?: 'provider-output-limit' | 'provider-stream-dropped' }[];
  run: {
    id: string;
    phase: 'running' | 'completed' | 'cancelled' | 'failed' | 'interrupted';
    activity: readonly { id: string; label: string }[];
    tools: readonly { id: string; label: string; state: 'pending' | 'running' | 'completed' | 'error' | 'denied' }[];
  } | null;
}
export interface TurnSendRequest {
  readonly sessionId:string;
  readonly requestId:string;
}

export interface WorkspacePort {
  readonly stage02?:import('./stage02-port.ts').Stage02Port;
  inlineVersion?(input:import('./inline-version-port').InlineVersionCommand):Promise<void>;
  chatExtensionAnswer?(request:{sessionId:string;answer:import('../host/chat-extension-cards').ChatExtensionAnswer}):Promise<boolean>;
  readonly archivedDeletion?:ArchivedDeletePort;
  readonly conversationDocuments?:import('./conversation-documents-port').ConversationDocumentsPort;
  readonly conversationImages?:import('./conversation-images-port').ConversationImagesPort;
  readonly conversationFiles?:import('./conversation-files-port').ConversationFilesPort;
  readonly toolSettings?:import('./tool-settings-port').ToolSettingsPort;
  readonly skillInventory?:import('./skill-inventory-port').SkillInventoryPort;
  readonly workingMemory?:import('./working-memory-port').WorkingMemoryPort;
  readonly agentManagement?:import('./agent-management-port').AgentManagementPort;
  readonly instructions?: InstructionsPort;
  readonly agentInstructions?: (profileId:string)=>InstructionsPort;
  readonly providerConnections?: ProviderConnectionsPort;
  readonly dispatchNativeConversation?: NativeConversationDispatch;
  read(): Promise<WorkspaceView>;
  subscribe(onView: (view: WorkspaceView) => void, onDisconnected?: () => void,
    onReasoning?: (frame:BrowserReasoningFrame|null)=>void): () => void;
  selectSession(id: string): Promise<void>;
  createConversation?():Promise<void>;
  manageConversation?(command:ChatMetadataMutation):Promise<void>;
  selectAgent(id: string, context?:{sessionId:string;responderRevision:number}): Promise<void>;
  selectModel?(id: string, revision: number): Promise<void>;
  selectConversationModel?(input:{sessionId:string; id:string|null; settingsRevision:number; projectionRevision:number}):Promise<void>;
  /** Resolves on admission, not after the response. */
  send(text: string, request?:TurnSendRequest): Promise<void>;
  stop(): Promise<void>;
}
