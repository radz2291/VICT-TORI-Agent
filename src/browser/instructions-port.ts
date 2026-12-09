export interface InstructionsDraft {
  readonly revision: number;
  readonly instructions: string;
  readonly canApply?: true;
  readonly appliedInstructionsRevision?: number;
  readonly draftApplied?: boolean;
}

export type DraftSave = { state: 'saved'; draft: InstructionsDraft } | { state: 'conflict' };

export interface InstructionsPort {
  read(): Promise<InstructionsDraft>;
  save(draft: InstructionsDraft): Promise<DraftSave>;
  apply?(revision: number): Promise<DraftSave>;
}

export function createInstructionsPort(onDisconnect: () => void, profileId?:string): InstructionsPort {
  const root=profileId===undefined?'/api/environment/instructions':
    '/api/environment/agents/'+encodeURIComponent(profileId)+'/instructions';
  async function request(draft?: {revision:number;instructions?:string}, apply=false): Promise<Response> {
    const response = await fetch(root + (apply ? '/apply' : ''), {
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
    if (data.appliedInstructionsRevision !== undefined &&
        (!Number.isSafeInteger(data.appliedInstructionsRevision) || data.appliedInstructionsRevision < 0 || data.canApply !== true)) {
      throw new Error('Invalid applied instructions response');
    }
    if (data.draftApplied !== undefined && typeof data.draftApplied !== 'boolean') throw new Error('Invalid draft status');
    return {
      revision: data.revision, instructions: data.instructions,
      ...(data.draftApplied === undefined ? {} : {draftApplied: data.draftApplied}),
      ...(data.canApply === true ? { canApply: true as const } : {}),
      ...(data.appliedInstructionsRevision === undefined ? {} : { appliedInstructionsRevision: data.appliedInstructionsRevision }),
    };
  }

  return {
    async read() { return project(await request()); },
    async save(draft) {
      const response = await request({revision:draft.revision,instructions:draft.instructions});
      return response.status === 409 ? { state: 'conflict' } : { state: 'saved', draft: await project(response) };
    },
    async apply(revision) {
      const response = await request({revision}, true);
      return response.status === 409 ? { state: 'conflict' } : { state: 'saved', draft: await project(response) };
    },
  };
}
