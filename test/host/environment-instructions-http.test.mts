import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { startLocalWorkspaceServer, type LocalWorkspacePort } from '../../src/host/local-http.ts';
import { SettingsError } from '../../src/settings/owner-settings.ts';

test('instructions load, save, and apply are distinct authenticated and versioned operations', async () => {
  const assetsDir = await mkdtemp(join(tmpdir(), 'tori-instructions-http-'));
  const createWorkspacePort = (): LocalWorkspacePort => ({
    read: async () => ({revision:0,sessions:[],agents:[],sessionId:null,agentId:null,messages:[],run:null}),
    subscribe: () => () => {}, selectSession: async () => {}, selectAgent: async () => {},
    send: async () => {}, stop: async () => {},
  });
  let current: {revision:number;instructions:string;appliedInstructionsRevision?:number} = { revision: 0, instructions: '' };
  let applies = 0;
  const draftSettings = {
    async view() { return {...current, internal: 'not for projection'}; },
    async setInstructions(revision: number, instructions: string) {
      if (revision !== current.revision) throw new SettingsError('TORI_SETTINGS_STALE');
      return current = {...current, revision: revision + 1, instructions};
    },
  };
  const paths = { draft: '/api/environment/instructions', apply: '/api/environment/instructions/apply' };
  try {
    for (const writable of [false,true]) {
      const server = await startLocalWorkspaceServer({
        assetsDir, createWorkspacePort,
        instructions: {
          ...draftSettings,
          ...(writable ? {
            async applyInstructions(revision: number) {
              if (revision !== current.revision) throw new SettingsError('TORI_SETTINGS_STALE');
              applies++;
              return current = {...current, revision: revision + 1, appliedInstructionsRevision: revision + 1};
            },
          } : {}),
        },
      });
      try {
        const url = (path: keyof typeof paths) => server.origin + paths[path];
        assert.equal((await fetch(url('draft'))).status,401);
        const session = await fetch(server.bootstrapUrl,{redirect:'manual'});
        assert.equal(session.status,303);
        const Cookie = session.headers.getSetCookie()[0]?.split(';')[0];
        assert.ok(Cookie);
        const read = () => fetch(url('draft'), {headers:{Cookie}});
        const post = (path:keyof typeof paths, body:object, Origin=server.origin) =>
          fetch(url(path), {method:'POST',headers:{Cookie,Origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
        const view = await read();
        assert.equal(view.headers.get('cache-control'),'no-store');
        assert.deepEqual(await view.json(),{revision:0,instructions:'',...(writable ? {canApply:true} : {})});
        if (!writable) {
          assert.equal((await post('apply',{revision:0})).status,404);
          continue;
        }
        assert.equal((await fetch(url('apply'),{headers:{Cookie}})).status,405);
        assert.equal((await post('apply',{revision:0},'http://elsewhere.invalid')).status,403);
        assert.equal((await post('apply',{revision:0,instructions:'Unapproved replacement'})).status,400);
        const saved = await post('draft',{revision:0,instructions:'Private saved draft'});
        assert.deepEqual(await saved.json(),{revision:1,instructions:'Private saved draft',canApply:true});
        assert.equal(applies,0);
        assert.equal((await post('apply',{revision:0})).status,409);
        assert.equal(applies,0);
        const applied = await post('apply',{revision:1});
        assert.equal(applied.status,200);
        assert.deepEqual(await applied.json(),{revision:2,instructions:'Private saved draft',canApply:true,appliedInstructionsRevision:2});
        assert.equal(applies,1);
      } finally { await server.close(); }
    }
  } finally { await rm(assetsDir,{recursive:true,force:true}); }
});