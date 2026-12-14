# ChatGPT plan Builder qualification

An owner using the cumulative Windows release opens Settings → Models & providers,
connects the existing ChatGPT plan route through its app-specific consent flow, and
selects its qualified GPT model in ordinary chat. A fictional Film Practice Log
brief should load the installed Builder guidance, pause at the stock Prepare
decision, stage a candidate and open Preview → Try. A fictional save should
survive reload before any installation decision. A disabled or ungranted
connection should remain unavailable.

| Step | Installed boundary | Evidence required |
| --- | --- | --- |
| Connect and send | Stock Settings and Conversation, exact route, account model and admitted turn | Controlled OAuth and Responses exchange in an isolated Windows owner-mode app, catalogue parity, no cross-workspace grants |
| Build and Prepare | Native VICT–Mastra skill functions, governed Builder input and explicit VICT preparation approval | Namespaced tool definitions on public Responses, matching stateless results, exact scope and invalid input refusal |
| Read Thinking | Existing provider-approved summary source | Ordered summaries limited to that turn, no raw metadata or private continuation in ordinary history |
| Preview, Try and reload | Stock detached trial on the exact candidate | Visible fictional record after reload, unchanged serving selection, no installation |

Baseline is Tori `9d45598ae1e7cf054ca4f4057315fd646373fbcc`, serving code
`f69339077cd4fdbff1ff04dae4ffcbc8f3ec61c8`, VICT Foundry CF03
`4bfac02691539cb9f02aef3b7753a1030e99b2cf`, VICT–Mastra overlay
`810b647b90fcc47b5077184b1d1b88a90964e4a5`, and Mastra Core
`1.88.0-alpha.10`. The prior build's stock controls, VICT authority, signed-in
provider and stock Builder are already present. The two gaps are the installed
adapter's text-only boundary and Builder's exact model admission. OpenAI's
public SIWC Responses preview supports namespaced functions on the same fixed
endpoint. The first adapter proof must show the pinned Mastra gateway serializes
that shape and handles a matching tool result with the provider's stateless
requirements. No private interface, separate agent harness, or alternate grant is
part of this path. Live use remains separate from any controlled evidence.
[OpenAI SIWC inference](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference) ·
[SIWC limitations](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations) ·
[Installed baseline](guarded-cumulative-follow-up.md)

## Windows candidate and repeatable checks

The upstream provider contract is [VICT draft #9](https://github.com/radz2291/vict-02/pull/9)
at `e28a509f308c2310394e5c56496ff87340abd5d0`. Its first capability commit is
`7577b07491326ce1582ed04c865b28637f624fbc`. The exact adapter archive SHA-256 is
`e2084e8e541708a2db83104ee48092c47f5b370343dff4e63c58eab7f926cc0e`. The package
set verifies 19 pins at `sha256:81b873e55457f28d36f2aad1ee55944ac7aeb3591cf8f471193ab5677ee67442`.
A Windows Node 24.22.3 and Vite 6.4.3 build produced 22 assets at manifest SHA-256
`00d982d431d6e1390f8a2ba70e7e8bd396cd0ad736519976e0a79fddd5741b26` using the
same sorted LF path and hash format as the [guarded review](guarded-cumulative-follow-up.md).
The guarded base was clean-installed before the rebuilt package was applied.
All 98 installed Mastra members were compared with the pinned archive.
[Exact receipt](../../../vendor/stage04/chatgpt-plan-builder-receipt.json)

- The upstream capability tests passed four independent cases. Installed SIWC
  wire tests passed four cases including namespace, model and premature end
  refusal, same-turn result and opaque state pairing and default text-only
  transport. Both used intercepted transport.
- The installed owner-mode Windows browser showed the accepted 317-route
  catalogue. A synthetic app-specific grant entered through the trusted
  Settings persistence port, followed by the usual active model selection.
  Native search, load and reference tools used the exact Builder skill
  `sha256:6f0bbb1d8aec221ded24705db97f84b6193e20d6b66cbbdd29a63c8698115f1d`.
  Prepare paused for the explicit decision. Its candidate and native receipt
  correlated with one fictional Film Practice Log save and read-back after
  reload. The candidate was `febe8f14e1ecf61be363d3501fa688df` revision 1.
  The active release and selection occurrence were preserved. The separate
  `--unsupported-model` run showed the chat-only message for GPT-6.1 Sol
  in Builder and made zero provider requests.
- Six intercepted public Responses requests carried 0, 1, 2, 3, 4, then 0
  prior tool results. The four same-turn continuations used the associated
  opaque state. The later ordinary chat sent its public history without prior
  tool records, skill text, display summaries or opaque state. The browser
  showed the approved Thinking summary and chronological tool diagnostics in
  their own regions. A separate ordinary ChatGPT parity run reopened the same
  retained summary and observed eight updates across four segments per reply.
- The inherited guarded Windows archive proof confirmed named Cancel, wrong
  and stale receipt refusal, durable Pending, cold restart, sibling read-back,
  preserved release selection and zero retained target canaries. The 1200 px
  and 390 px browser fixtures exited cleanly.
- Six installed Foundry composer assertions passed. Eight focused native
  consent, ordered Thinking and trace tests passed. The actual owner account
  and any current granted model entitlement were outside these runs.

```powershell
& $node scripts/verify-stage02-package-pins.mjs vendor/stage02/manifest.json package-lock.json
& $node node_modules/vite/bin/vite.js build
& $node scripts/verify-stage02-composer.mjs candidate
& $node --disable-warning=ExperimentalWarning test/host/stage04-chatgpt-builder.proof.mts var/browser-build $worker
& $node --disable-warning=ExperimentalWarning test/host/stage04-chatgpt-builder.proof.mts var/browser-build $worker --unsupported-model
& $node --disable-warning=ExperimentalWarning test/host/stage04-thinking-parity.proof.mts chatgpt var/browser-build
& $node --disable-warning=ExperimentalWarning test/host/stage04-guarded-delete.proof.mts $worker
& $node --disable-warning=ExperimentalWarning --test test/host/chatgpt-plan-provider.test.ts test/host/environment-plan-sign-in-http.test.mts test/host/ordered-thinking-retention.test.ts test/host/ordered-turn-trace.test.ts
```

The browser proof uses the existing disposable Playwright setup and
`TORI_BUILDER_PROOF_CHROMIUM`. Prepare the native worker with
`scripts/prepare-stage04-windows-worker.ps1` and the exact Wasmtime and QuickJS
artifacts it verifies. The candidate and the test harness share
`createWindowsToriReview`. The original Settings catalogue, regular owner
workspace and saved credentials are outside the review. A live run still
requires the owner's app-specific eligible sign-in in the new isolated
workspace. Public support for SIWC tool calls and the controlled Windows pass
do not establish that the owner granted this app access on the new workspace.

## Foundry material for fresh review

App skill `.agents/skills/tori-extension-builder/SKILL.md` comes from this
consumer branch. The baseline Foundry skill is VICT CF03
`.agents/skills/vict-app-foundry/SKILL.md` at
`4bfac02691539cb9f02aef3b7753a1030e99b2cf`. The proposed upstream package pin
adds provider qualification guidance in the same skill's
`references/extension-conventions.md` at
`e28a509f308c2310394e5c56496ff87340abd5d0`.

## Independent owner-control challenge and repair

A separate Foundry source review held executable
`367f935d8e30bc8ad3720e5ec46d4b8df2d8d86d`. Its app-scoped grant was captured
when the executor opened. A Builder turn could keep that grant for a later
model step after the connection was disabled. The existing VICT decision
still fenced the write.

Tori now rechecks the current native release and active session, plus the
exact enabled connection, Settings revision, model and protected reference
whenever the signed-in adapter resolves a token for a Responses request. An
invalid or changed binding stops before provider dispatch. A request that was
already dispatched is outside this continuation check.

The `--disconnect-during-build` Windows browser fixture disabled the synthetic
connection through the native Settings endpoint after the first intercepted
request. The turn visibly failed before any continuation reached the transport
and produced zero staged candidates. It preserved the serving selection.
No provider account participated. The negative model selection, inherited
guarded Delete, scenario-specific Stage 1–3 tests and native Composer assertions
were checked separately. A second clean Windows `npm ci` installed all 408
packages from the final pin and rebuilt the same 22 assets. The repair changes
host code and fixtures. It uses that same compiled browser and the same pinned
VICT–Mastra archive.

```powershell
& $node --disable-warning=ExperimentalWarning test/host/stage04-chatgpt-builder.proof.mts var/browser-build $worker --disconnect-during-build
```
