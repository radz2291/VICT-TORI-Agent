# Live ChatGPT Plan Film Practice Log qualification

**HELD · 14 December 2026 MYT.** One authorized live turn on the isolated
cumulative Windows app reached the installed Builder skill. Both Prepare
attempts failed before approval. No candidate reached Preview or Try.

| Binding | Exact runtime |
| --- | --- |
| Tori executable | `e0740aeb2a01d180fe33bd8987fa65b7e4fb4813`, draft PR #13 |
| VICT–Mastra | `18ed281238d33f9114b9255478b9d0ac2ff7a866`, draft PR #9 |
| Windows and packages | Node 24.22.3, 19-package digest `sha256:aacd06f549f11c308081b5a3adb04059e6d28395d2d3e45aadd83c57e237bb51` |
| Browser assets | 22 files, digest `sha256:00d982d431d6e1390f8a2ba70e7e8bd396cd0ad736519976e0a79fddd5741b26` |
| Serving selection | `v1_bf3aecac8ed6caf6c271af92f594c4f2a4841d2b78b8abf31c5b0803a51d6e1d`, occurrence 2 before and after |

The app-specific connection offered GPT-6.2 Sol and GPT-6.1 Sol. Settings
showed native tools and Thinking summaries for GPT-6.2 Sol. The test
enabled the existing connection inside the isolated Tori workspace and
chose GPT-6.2 Sol only in the new test conversation. It did not run a
connection probe or change the workspace-wide default.

- **Live dispatch.** The fictional Film Practice Log turn was admitted at
  19:43:42.676 MYT on `openai-chatgpt-plan` / `gpt-6.2-sol`. The assistant
  reply completed. The ordered trace showed successful `search_skills`
  → `load_skill` → `skill_read`. The exact turn's stored result identified
  `tori-extension-builder` revision
  `sha256:6f0bbb1d8aec221ded24705db97f84b6193e20d6b66cbbdd29a63c8698115f1d`.
  The browser displayed the approved Thinking summary and its place in
  Response details.
- **Prepare refusal.** Both calls emitted `VICT_TOOL_FAILED` in the public
  trace. The scoped tool results reported `vict-contract-rejected`. The
  turn had zero approval records and zero durable Prepare invocations.
  The Builder and worker had zero staged candidates and Prepare receipts.
- **Cause.** Both model outputs included `role: null` on three fields without
  a special role. The contract accepts an omitted role or a declared role
  string. Both original fictional inputs failed the pinned parser. Omitting
  only the null role keys made both pass the same parser in memory.
  No raw argument, account identifier, credential, Thinking text or private
  transcript is included.
- **Limits.** No second live prompt was sent. There was no approval, Preview,
  Try save, read-back or installation. The [prior controlled
  proof](chatgpt-plan-builder.md#single-model-account-and-final-inspection-checks)
  and [earlier live proof on PR #12](live-film-practice-log-pr12.md) retain
  their original runtime attribution. Exact-build live completion and owner
  acceptance remain open.

## Reproduce the parser boundary offline

Use the exact runtime checkout and pinned Node. This calls only the input
parser with a fictional brief.

```powershell
@'
import assert from 'node:assert/strict';
import {briefContract} from './extensions/builder/adapter.ts';
const fixture = {
  slug: 'fictional-rehearsal-log', title: 'Fictional Rehearsal Log',
  description: 'Disposable parser check.',
  fields: [
    {name: 'practiceDate', label: 'Practice date', codec: 'date', required: true, role: 'group-date'},
    {name: 'practice', label: 'What I practiced', codec: 'text', required: true},
  ],
};
assert.equal(briefContract.parse(fixture).ok, true);
assert.equal(briefContract.parse({
  ...fixture, fields: [fixture.fields[0], {...fixture.fields[1], role: null}],
}).ok, false);
'@ | & $node --disable-warning=ExperimentalWarning --input-type=module -
```
