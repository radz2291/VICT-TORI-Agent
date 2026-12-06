export interface InstructionsDraft {
  readonly revision: number;
  readonly instructions: string;
}

export type DraftSave = { state: 'saved'; draft: InstructionsDraft } | { state: 'conflict' };

export interface InstructionsPort {
  read(): Promise<InstructionsDraft>;
  save(draft: InstructionsDraft): Promise<DraftSave>;
}

export function createInstructionsPort(onDisconnect: () => void): InstructionsPort {
  async function request(draft?: InstructionsDraft): Promise<Response> {
    const response = await fetch('/api/environment/instructions', {
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      ...(draft ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(draft) } : {}),
    });
    if (response.status === 401) onDisconnect();
    if (!response.ok && !(draft && response.status === 409)) throw new Error('Instructions request unavailable');
    return response;
  }

  async function project(response: Response): Promise<InstructionsDraft> {
    const data = await response.json() as Partial<InstructionsDraft> | null;
    if (!data || typeof data.revision !== 'number' || !Number.isSafeInteger(data.revision) ||
        data.revision < 0 || typeof data.instructions !== 'string' || data.instructions.length > 32768) {
      throw new Error('Invalid instructions response');
    }
    return { revision: data.revision, instructions: data.instructions };
  }

  return {
    async read() { return project(await request()); },
    async save(draft) {
      const response = await request(draft);
      return response.status === 409 ? { state: 'conflict' } : { state: 'saved', draft: await project(response) };
    },
  };
}
