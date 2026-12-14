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

## Transport repair and controlled Windows verification

Tori runtime `e2dda29ce7f272e5ec67930562f6bc399f86aa67` pins VICT–Mastra
`27bba9efb3ed0a8d9f63b414e9904c40a029d94a`. The direct model task sent the
unprojected schema. A separate controlled capture through the full installed
Tori and Mastra path showed why the live inputs differed. Mastra made
`fields[].role` required in the provider schema, added a null branch, and
identified it as an originally optional property with `x-optional`. The
exact function request used `strict: false`. The contract mismatch arose
in Mastra's compatibility projection upstream of the provider request.
[OpenAI function-calling semantics](https://developers.openai.com/api/docs/guides/function-calling#strict-mode)

The Plan adapter now restores absence only for a null property on the exact
admitted tool whose captured schema contains the explicit optional marker
and nullable projection. It walks declared object and array shapes and
preserves the original provider arguments for same-turn continuation.
Required values, unknown fields, names and non-null enum values still reach
the existing validators. Tori's Builder declaration, canonical parser,
capability admission and separate approval remain the authority.

The VICT archive reproduced from its committed source and matched all 101
installed files. Its SHA-256 is
`dbff4cf35415541621efc0d502e20c79188b54cf6f8f97cc31c984fd90be4ac4`.
The 19-package set verified at
`sha256:f2070acaaf22d7312cc36bc3958f3787276c1d52a8916877156b843dfffc9f34`.
Windows Node 24.22.3 and Vite 6.4.3 produced 22 assets at manifest
`sha256:00d982d431d6e1390f8a2ba70e7e8bd396cd0ad736519976e0a79fddd5741b26`.
A second build with the final archive installed produced identical browser
assets.

- In controlled native Windows chat, the sanitized Responses fixture sent
  three null optional roles. The installed skill loaded, one explicit Prepare
  decision appeared, and the broker linked its receipt to candidate
  `6741dc14092c54a96a877c9992b7a1f9` revision 1. Preview and Try saved and
  reloaded the fictional entry. The Thinking summary and the 317-route
  catalogue were present. The mounted selection did not advance.
- Required null and an unrecognized role failed the unchanged contract.
  An unregistered action and a disconnected continuation were refused.
  Each refusal produced zero approved preparation and zero staged candidates.
  The installed wire checks also covered preserving unknown keys, required
  nulls and the issuer's exact same-turn arguments.
- Seven installed wire checks counted by the test runner, four capability
  resolver checks, seven focused Tori checks and six installed Composer
  assertions passed. The matched mounted Foundry briefing and trace observed
  the controlled release at occurrence 2 with 212 nodes and 242 relations.
  Its optional Designer browser endpoint remained unavailable.

The existing signed-in workspace still serves the failed executable. Its
supported restart marker remounts the same host in the running Node process,
whose code, package digest and composition were captured at startup. The
corrected launcher creates a separate native review workspace and private
vault. There is no supported in-place code replacement or grant transfer
between these launchers. The next live proof requires app-specific owner
consent in the corrected isolated workspace. No restart, credential transfer
or live request was performed for this repair.

```powershell
& $node scripts/verify-stage02-package-pins.mjs vendor/stage02/manifest.json package-lock.json
& $node node_modules/vite/bin/vite.js build --emptyOutDir
$env:TORI_STAGE04_WINDOWS_WORKER = $worker
& $node --disable-warning=ExperimentalWarning --test test/stage04/builder.test.mts test/host/provider-capabilities.test.mts
& $node --disable-warning=ExperimentalWarning test/host/stage04-chatgpt-builder.proof.mts var/browser-build $worker
& $node --disable-warning=ExperimentalWarning test/host/stage04-chatgpt-builder.proof.mts var/browser-build $worker --invalid-builder-input
& $node --disable-warning=ExperimentalWarning test/host/stage04-chatgpt-builder.proof.mts var/browser-build $worker --unknown-action
& $node --disable-warning=ExperimentalWarning test/host/stage04-chatgpt-builder.proof.mts var/browser-build $worker --disconnect-during-build
& $node --disable-warning=ExperimentalWarning test/host/stage04-provider-inspection.proof.mts var/browser-build $worker
```

[Upstream reproduction and wire checks](https://github.com/radz2291/vict-02/blob/27bba9efb3ed0a8d9f63b414e9904c40a029d94a/packages/mastra/compat/tori-chatgpt-plan/README.md)
