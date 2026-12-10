export interface ManagedAgent {
  readonly id: string;
  readonly title: string;
  readonly revision: number;
  readonly status: 'active' | 'archived';
  readonly builtin: boolean;
}

export interface AgentManagementView { readonly profiles: readonly ManagedAgent[] }

type AgentTarget = { id: string; revision: number };
export type AgentAction = { action: 'create'; title: string; instructions: string; requestId: string } |
  (AgentTarget & ({ action: 'rename'; title: string } | { action: 'archive' | 'restore' } |
    { action: 'delete'; confirmation: string }));

export interface AgentManagementPort {
  read(): Promise<AgentManagementView>;
  mutate(action: AgentAction): Promise<AgentManagementView>;
}

export class AgentManagementError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string) {
    super('Agent management request failed');
    this.status = status;
    this.code = code;
  }
}

export function createAgentManagementPort(onUnauthorized: () => void): AgentManagementPort {
  async function request(action?: AgentAction): Promise<AgentManagementView> {
    const response = await fetch('/api/agents', {
      credentials: 'same-origin', cache: 'no-store', redirect: 'error',
      ...(action ? {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(action)} : {}),
    });
    if (response.status === 401) onUnauthorized();
    if (!response.ok) {
      const body = await response.json().catch(() => undefined) as {error?: unknown} | undefined;
      throw new AgentManagementError(response.status, typeof body?.error === 'string' ? body.error : '');
    }
    return await response.json() as AgentManagementView;
  }
  return { read: () => request(), mutate: request };
}
