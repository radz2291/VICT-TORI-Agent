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

## Installed adapter correction and Windows verification

The earlier shared resolver correctly checked route and model, but Tori supplied
an always-on GPT-6.2 Sol tool fact. Regular Settings used the text-only Plan
adapter. The cumulative owner review used the namespaced-tool adapter. The
reported native tool support could therefore disagree with the transport.

VICT–Mastra `18ed281238d33f9114b9255478b9d0ac2ff7a866` now describes the
immutable configuration used to prepare the model. Tori projects those
descriptors into the shared resolver. It requires the exact installed
Thinking source to match the mounted display port. Builder eligibility also
requires active connection, model, workspace and extension authority.
The reviewed archive SHA-256 is
`868d66a9277f69dba80aa856488dad181ec2e73382665b26852148ca57c6892e`.
Repacking from the committed upstream head reproduced every byte.
The Windows consumer compared all 101 installed Mastra files against the
archive and verified 19 package pins at
`sha256:aacd06f549f11c308081b5a3adb04059e6d28395d2d3e45aadd83c57e237bb51`.
The browser assets were rebuilt with Node 24.22.3 and Vite 6.4.3.

- The authenticated ordinary Settings path reported GPT-6.2 Sol chat and
  summaries with native tools unsupported. Both controlled turns sent zero
  SDK tools, streamed eight Thinking updates across four segments and
  retained the same approved reply summary across native restart.
- The cumulative Settings path reported native tools supported for the same
  model, with connection state shown separately. The Windows browser
  confirmed all 317 catalogue entries. The intercepted turn loaded skill
  `sha256:6f0bbb1d8aec221ded24705db97f84b6193e20d6b66cbbdd29a63c8698115f1d`,
  paused at explicit Prepare and produced candidate
  `687e16209c09adb4043e8a2b49d26cd0` revision 1. Preview and Try saved and
  reloaded a fictional Film Practice Log entry. The six Responses requests
  included four same-turn opaque continuations. The warm ordinary reply
  shared public history alone. The serving selection did not change.
- GPT-6.1 Sol showed chat-only Builder guidance and made zero requests.
  Disabling the connection during a Build stopped before the next provider
  dispatch and left zero staged candidates. The installed adapter matrix
  also checks unknown routes and models, disabled connections, alternate
  endpoints, and missing or different display sources. Both app setup
  modes match the same accepted catalogue digest.
- The controlled Coding Plan Thinking fixture observed SDK tool counts
  `4,4,2,2,0,0` and display updates `0,0,0,0,2,2`. Its two skills-only
  turns had zero admitted effect tools and neither rendered Thinking. The
  two tool-free turns displayed the approved stream, including after restart.
- Six installed composer assertions and eight consent and ordered trace tests
  passed. The historical live and full lifecycle receipts above keep their
  original build attribution.

### Installed description and App Map coverage

The Windows proof used the trusted mounted Foundry description and trace
against the guarded baseline and cumulative candidate. The selected release,
generation and structure digest agreed with the candidate Foundry briefing.
The baseline exposed 10 actions, two routes, four partial capabilities and
zero inspected workflows. The cumulative candidate exposed 19 actions,
five routes, 31 partial capabilities and 14 partial workflows. Both report
one opaque host boundary. At occurrence 2 the mounted source for
`tori.builder.prepare` matched. The trace showed its effect, declared
workflow, input and result contracts and the bound Tori agent.
This inspection does not show account grants, provider request transport,
session policy decisions or executed turn receipts.

The Designer URL-mode viewer could not open the installed description
through these launchers. `/__governed/description` returned 401 without
the session and 404 with it on both. The authenticated Tori native
inspection endpoint returned 200 on the baseline and 404 on the cumulative
server. The cumulative evidence used the mounted application's read-only
Foundry SDK through the disposable harness. No inspection endpoints were
added.

### Reproduce the correction

Use the packaged Node and worker prerequisites described above. All model
streams below are intercepted. The regular Settings proof uses the
ordinary guarded owner-local startup and its authenticated Settings route.

```powershell
& $node scripts/verify-stage02-package-pins.mjs vendor/stage02/manifest.json package-lock.json
& $node node_modules/vite/bin/vite.js build
& $node --disable-warning=ExperimentalWarning --test test/host/provider-capabilities.test.mts
& $node --disable-warning=ExperimentalWarning test/host/stage04-thinking-parity.proof.mts chatgpt var/browser-build
& $node --disable-warning=ExperimentalWarning test/host/stage04-thinking-parity.proof.mts coding-plan var/browser-build $worker
& $node --disable-warning=ExperimentalWarning test/host/stage04-chatgpt-builder.proof.mts var/browser-build $worker
& $node --disable-warning=ExperimentalWarning test/host/stage04-chatgpt-builder.proof.mts var/browser-build $worker --unsupported-model
& $node --disable-warning=ExperimentalWarning test/host/stage04-chatgpt-builder.proof.mts var/browser-build $worker --disconnect-during-build
& $node --disable-warning=ExperimentalWarning test/host/stage04-provider-inspection.proof.mts var/browser-build $worker
```

Upstream source and wire commands are in the
[compatibility recipe](https://github.com/radz2291/vict-02/blob/18ed281238d33f9114b9255478b9d0ac2ff7a866/packages/mastra/compat/tori-chatgpt-plan/README.md).
The pinned Foundry skill remains the version identified above. Fresh independent
review of this replacement and an exact-build live run with eligible app-specific
authorization remain open. No owner acceptance or generated extension installation
was recorded.


## Single-model account and final inspection checks

The Windows account fixture returned only `gpt-6.1-sol` from the intercepted
ChatGPT model catalogue. The real Plan provider filtered and saved that list
through the trusted Settings connection port. The actual composer offered
GPT-6.1 Sol and the workspace-default shortcut. Ordinary chat completed using
that account model and sent zero SDK tools or prior tool results. The
**Extension Builder** entry displayed the chat-only refusal. The whole check
made one intercepted Responses request, for the ordinary reply. The Builder
visit made zero, staged no candidate and left the Settings revision, model
selection and serving occurrence unchanged. The fixture used an in-memory
consent double and never opened provider sign-in.

Windows integrated Builder launchers now use the installed capability resolver.
The separate exact provider predicate continues to scope Scene Review and the
installed record-write contribution. The isolated deterministic fixtures and
historical one-shot qualification retain their explicit fixture route.
They are outside the cumulative product launcher and cannot supply a route
predicate to its Builder registration. No request-text heuristic is used.
The two provider qualification launchers each passed a controlled native
Builder invocation and Daily Reset Try with two same-date saves, one distinct
date and the latest next step. Seven focused account, capability and Builder
tests passed. Coding Plan Thinking still displayed only for tool-free requests.

The cumulative GPT-6.2 Sol browser passed the governed positive path again
through skill revision `sha256:6f0bbb1d8aec221ded24705db97f84b6193e20d6b66cbbdd29a63c8698115f1d`,
candidate `1186a2acd39bc0e73fc2729404b05526` revision 1, Preview, Try save,
reload and warm chat. The connection-disable fixture stopped after one
intercepted request and left zero candidates. The clean asset build produced
22 files at manifest SHA-256
`00d982d431d6e1390f8a2ba70e7e8bd396cd0ad736519976e0a79fddd5741b26`.
The 19 package pins retain digest
`sha256:aacd06f549f11c308081b5a3adb04059e6d28395d2d3e45aadd83c57e237bb51`.
The checkout reused its verified dependencies. No duplicate install was needed.

### Foundry verdict

The mounted SDK check is a **PASS for the selected structure, safe briefing
and trace**. It directly inspected VICT's source-derived App Map model with
212 entities and 242 relations. Its source matched, and its installed layer
matched release, generation and structure digest at selection occurrence 2.
The declared Prepare-to-effect edge appeared both in the graph and in the
scoped trace. The ordinary baseline and cumulative candidate compare
10 and 19 declared actions and each reports one opaque host boundary.
The product proof separately links the actual native Prepare run and broker
receipt with the staged candidate and disposable form result.

**Designer browser rendering is unverified.** The pinned Foundry inspection
reference explicitly specifies briefing and trace as the supported fallback
when the viewer or connector is unavailable. The optional installed-description
bridge needs a compatible App Map web build and a safe description. Its URL
mode cannot use Tori's unavailable `/__governed/description` route.
The upstream CF03 Designer example mounts its own Shift Desk fixture and
cannot establish Tori's installed browser map. The gate requires comparison
of the source-derived map against the selection. The SDK receipt supplies
that structural comparison and reports its limits. No new endpoint or
inspection grant was added.
[Pinned inspection reference](https://github.com/radz2291/vict-02/blob/4bfac02691539cb9f02aef3b7753a1030e99b2cf/.agents/skills/vict-app-foundry/references/inspection.md)
[Pinned App Map bridge](https://github.com/radz2291/vict-02/blob/4bfac02691539cb9f02aef3b7753a1030e99b2cf/.agents/skills/vict-app-foundry/map/README.md)
[CF03 example](https://github.com/radz2291/vict-02/blob/4bfac02691539cb9f02aef3b7753a1030e99b2cf/examples/cf03-app-map/README.md)

```powershell
& $node node_modules/vite/bin/vite.js build --emptyOutDir
& $node --disable-warning=ExperimentalWarning test/host/stage04-chatgpt-builder.proof.mts var/browser-build $worker --unsupported-model
& $node --disable-warning=ExperimentalWarning test/host/stage04-chatgpt-builder.proof.mts var/browser-build $worker
& $node --disable-warning=ExperimentalWarning test/host/stage04-chatgpt-builder.proof.mts var/browser-build $worker --disconnect-during-build
& $node --disable-warning=ExperimentalWarning test/host/stage04-provider-inspection.proof.mts var/browser-build $worker
& $node --disable-warning=ExperimentalWarning test/host/stage04-provider-route-parity.proof.mts integrated build var/browser-build $worker
& $node --disable-warning=ExperimentalWarning test/host/stage04-provider-route-parity.proof.mts integrated build var/browser-build $worker --standard-zai
```

### Eventual owner sign-in

Use the cumulative app entry `scripts/launch-tori-windows.mts` with the pinned
prepared worker and a fresh private ready-file path. Open the launcher's
one-use address locally in Codex. In **Settings → Models & providers → Add
connection → Sign in with an account**, choose **ChatGPT** only when authorized
to do the live review. Select GPT-6.2 Sol if this app-specific consent offers
it. An account that offers GPT-6.1 Sol alone can use ordinary chat.
A separate explicit decision is required for installing an exact candidate.
The ready path plus `.stop` stops the isolated app and removes its disposable
workspace. Live provider verification and owner acceptance remain open.

```powershell
$reviewReady = Join-Path (Get-Location).Path ('var/chatgpt-owner-review-' + [guid]::NewGuid().ToString('N') + '.json')
& $node scripts/launch-tori-windows.mts $worker $reviewReady
```
