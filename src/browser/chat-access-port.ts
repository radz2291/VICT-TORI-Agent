export const chatAccessEndpoint = '/api/environment/chat-access';

export type ChatAccessKind = 'tool' | 'skill';
export type ChatAccessChange = Readonly<{
  kind: ChatAccessKind;
  id: string;
  agentId: string;
  revision: number;
  enabled: boolean;
}>;
export type ChatAccessItem = Readonly<{
  id: string;
  title: string;
  description: string;
  origin: string;
  version: string;
  approval?: boolean;
  assigned: boolean;
  effective: boolean;
  canAssign: boolean;
  reason?: string;
}>;
export type ChatAccessView = Readonly<{
  revision: number;
  agents: readonly {id: string; title: string}[];
  tools: Readonly<Record<string, readonly ChatAccessItem[]>>;
  skills: Readonly<Record<string, readonly ChatAccessItem[]>>;
}>;
export interface ChatAccessPort {
  read(): Promise<ChatAccessView | undefined>;
  change(command: ChatAccessChange): Promise<ChatAccessView>;
}
