import type { BrowserReasoningFrame } from '../host/reasoning-browser-bridge.ts';
import type { InstructionsPort } from './instructions-port';

export interface WorkspaceView {
  revision: number;
  qualificationMode?: 'synthetic' | 'chatgpt-plan';
  sessions: readonly { id: string; title: string }[];
  agents: readonly { id: string; title: string }[];
  sessionId: string | null;
  agentId: string | null;
  messages: readonly { id: string; role: 'user' | 'assistant'; text: string; author?: string }[];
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
  readonly instructions?: InstructionsPort;
  read(): Promise<WorkspaceView>;
  subscribe(onView: (view: WorkspaceView) => void, onDisconnected?: () => void,
    onReasoning?: (frame:BrowserReasoningFrame|null)=>void): () => void;
  selectSession(id: string): Promise<void>;
  selectAgent(id: string): Promise<void>;
  /** Resolves on admission, not after the response. */
  send(text: string, request?:TurnSendRequest): Promise<void>;
  stop(): Promise<void>;
}
