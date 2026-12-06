import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const expectedRevision = '4bfac02691539cb9f02aef3b7753a1030e99b2cf';
assert.ok(process.argv[2], 'Pass the built CF03 VICT checkout path.');
const victRoot = resolve(process.argv[2]);
const revision = execFileSync('git', ['-C', victRoot, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
assert.equal(revision, expectedRevision);
const { compose } = await import(pathToFileURL(join(victRoot, 'packages/scaffolder/src/composite.ts')));
const { parse, stringify } = createRequire(join(victRoot, 'package.json'))('yaml');
const fixture = join(victRoot, 'examples/cf03-shift-desk');
const root = mkdtempSync(join(tmpdir(), 'tori-composite-audit-'));

try {
  mkdirSync(join(root, 'declarations'));
  for (const path of ['app.yaml', 'declarations/desk.yaml', 'declarations/follow-up.yaml']) {
    cpSync(join(fixture, path), join(root, path));
  }
  const { assembly } = compose(root);
  assert.deepEqual([assembly.agents.length, assembly.workflows.length, assembly.triggers.length], [1, 1, 1]);
  console.log('Unmodified VICT fixture composed with one agent, workflow and schedule.');

  const manifest = parse(readFileSync(join(root, 'app.yaml'), 'utf8'));
  const followUp = parse(readFileSync(join(root, 'declarations/follow-up.yaml'), 'utf8'));
  const workflowId = 'additional.workflow';
  const actionId = 'additional.run';
  const addedModule = 'declarations/additional.yaml';
  const cases = [
    {
      contribution: { agents: [{ ...followUp.agents[0], id: 'additional.agent' }] },
      refusal: /Only one agent profile per release is supported/,
    },
    {
      contribution: {
        actions: [{ ...followUp.actions[0], id: actionId }],
        workflows: [{
          ...followUp.workflows[0],
          id: workflowId,
          actionId,
          graph: { ...followUp.workflows[0].graph, id: workflowId },
        }],
      },
      refusal: /Only one native workflow per release is supported/,
    },
    {
      contribution: { triggers: [{ ...followUp.triggers[0], id: 'additional.schedule' }] },
      refusal: /Only one schedule per release is supported/,
    },
  ];

  manifest.modules.push(addedModule);
  writeFileSync(join(root, 'app.yaml'), stringify(manifest));
  for (const { contribution, refusal } of cases) {
    writeFileSync(join(root, addedModule), stringify({ id: 'additional', ...contribution }));
    assert.throws(() => compose(root), { message: refusal });
    console.log(refusal.source);
  }
} finally {
  rmSync(root, { recursive: true, force: true });
}
