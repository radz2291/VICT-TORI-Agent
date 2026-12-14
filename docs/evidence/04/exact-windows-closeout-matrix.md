# Stage 4 exact Windows closeout matrix

**14 December 2026 MYT · Evidence for independent review.** The final
candidate’s product code is Tori `e2dda29ce7f272e5ec67930562f6bc399f86aa67`.
The existing live result is on draft PR #13. This continuation adds a fixture
assertion and evidence on draft PR #14. New executions used disposable
workspaces and intercepted or deterministic providers.

| Input | Verified identity |
| --- | --- |
| Installed provider source and archive | VICT–Mastra `27bba9efb3ed0a8d9f63b414e9904c40a029d94a` · SHA-256 `dbff4cf35415541621efc0d502e20c79188b54cf6f8f97cc31c984fd90be4ac4` |
| Installed packages | 19 archives matched the consumer manifest and lock. Package set `sha256:f2070acaaf22d7312cc36bc3958f3787276c1d52a8916877156b843dfffc9f34` |
| Windows engine and browser | Node 24.22.3, binary SHA-256 `86fc4785327db5f5c7558dc6156c543b433c313e813a222e088086222ab4afa6`. Chrome 158.0.8127.109 in a disposable Playwright 1.56.0 context |
| Browser assets | Reused the 22 reviewed assets at manifest `sha256:00d982d431d6e1390f8a2ba70e7e8bd396cd0ad736519976e0a79fddd5741b26`. The combined browser fixture loaded `/assets/index-BVAjsYnM.js`. |
| Isolated worker | Manifest SHA-256 `47b1af1cd4a5c5b5d04103c7559229a23212f08dfe3d9c27fcbcf3a30c276f95`. The manifest’s supervisor source digest matched the candidate. The worker read the exact hashed native helper, Wasmtime engine and guest. |
| Review instructions | VICT App Foundry `.agents/skills/vict-app-foundry/SKILL.md` at `4bfac02691539cb9f02aef3b7753a1030e99b2cf`. Tori `.agents/skills/tori-extension-builder/SKILL.md` at the candidate. [Pinned upstream skill](https://github.com/radz2291/vict-02/blob/4bfac02691539cb9f02aef3b7753a1030e99b2cf/.agents/skills/vict-app-foundry/SKILL.md) |

The disposable checks reused the verified installed package and asset inputs
by read-only use from the evidence worktree. The stage gate still calls for a
separate reviewer using a fresh exact consumer install. The owner’s signed-in
workspace and account were outside the fixtures.

## Serving owner-mode handoff

**PASS · Full Stages 0–4 app on MyTingkap.** The prior signed-in verification
launcher was unavailable on the host’s return. A separate instance of the
same product revision `e2dda29ce7f272e5ec67930562f6bc399f86aa67` was started
with `scripts/launch-tori-windows.mts` in ordinary owner mode and opened by
Codex’s built-in browser. It has its own empty connection store. The earlier
workspace, connection data and browser tabs were left alone.

- The serving tab showed Conversation, Scene Review and Extension Builder.
  Settings showed Models & providers, Agents, Extensions, Tools and Skills.
  The actual API-key menu rendered **316 distinct options**. The separate
  account menu showed **ChatGPT**. The standard **Z.AI** form opened as its
  own entry with **21 model choices**, distinct from Z.AI Coding Plan. The
  key field was empty and Save stayed disabled. No sign-in or connection
  changes were performed.
- The same exact serving process returned **317 routes** and **9,178
  route/model pairs** from its authenticated read-only Models & providers
  projection. Normalizing each route’s ID, label, auth method, custom
  endpoint flag, model-probe flag, and exact ordered model IDs and Thinking
  choices produced SHA-256
  `1622b360fad8baa96bb9797e6aaccc95f20cb4793838807f6c0fd1df428a1e25`.
  It matched the previously accepted pin in
  [the installed catalog test](../../../test/host/provider-capabilities.test.mts).
  The new workspace’s connection count was zero and no default was set.
  This is parity of exposed choices. Provider-specific account access was
  outside the handoff.
- The deliverable tab was left on **Models & providers**. The launcher was
  still listening after the checks. The local one-use entry and verification
  session were confined to the browser and a read-only receipt check.

## Six instruments on the same product code

| Instrument | Exact candidate result and boundary |
| --- | --- |
| Briefing | **PASS** through the pinned mounted SDK inspection path. Selected release `v1_7bcd4b14ddc95ed2e3e8f99efe72962fd3bf75a9f7642a9d8eafc31daddef4ab`, occurrence 2. Source matched, installed selection current, 212 map nodes and 242 relations. Inspector reported UI coverage partial and browser execution unobserved. Optional Designer URL-mode rendering remains unverified. |
| Trace | **PASS** for the mounted native action, contract, workflow and effect relations. The linked live turn and controlled Builder fixture independently cross-check the native approval/invocation, worker receipt and durable staged packet. The detached stock form append has its separate candidate-bound broker receipt. The Inspector reports declaration relationships, and the native and browser records provide execution evidence. [Live receipt](live-chatgpt-plan-film-practice-log.md#corrected-exact-build-live-pass) |
| Scaffold | **PASS** on installed Windows. The trusted authoring path used pinned composite `scaffold → addModule → checked`. Film Practice Log and Workshop Notebook had different portable record declarations, program digests and tree digests. The native worker and staged chat fixture confirmed that a generated result mounts as a detached stock form. |
| Playbooks | **PASS** on installed Windows. The same test selected `routed-workspace` and expanded the actual briefs through the installed authoring tool. The Film Practice Log declaration contained `nextExperiment` and the Workshop Notebook declaration omitted it. A request to supply the release-selection grant was refused. The three Builder tests passed without skips. |
| Operator | **PASS** on the cumulative Windows owner launcher. Ordinary chat used the actual Settings catalog. The browser reviewed the exact candidate through the same Settings link before and after the detached trial. It separately approved the Daily Reset installation, wrote one fictional installed form entry and one separately approved chat entry, disabled/re-enabled it and verified both entries, then approved rollback. The same-run underlying fixture asserted the approved preparation, ordered native events and the synthetic provider request phases. |
| Healer | **PASS** from the existing exact Windows controlled rerun. A generated Film Practice Log hit an unavailable pinned guest at occurrence 3. A failed repair preserved the selected release, record and history. The separately approved compatible ChangeSet restored occurrence 4, and a further write plus cold reopen retained both rows. [Exact Healer receipt](stage04-review-readiness.md#review-prerequisites-and-order) |

The cumulative lifecycle covered the keyboard Prepare decision, invalid
input followed by a correction, authorized Try Save and reload, installation
separate from the trial, warm Builder disable, and rollback. The browser
reported 316 API-key choices, ChatGPT account sign-in as a catalog option,
the custom endpoint form and layout at 1200 and 390 pixels. This was a
controlled UI journey. The existing authorized GPT-6.2 Sol live turn
supplies the required live Film Practice Log Build → Prepare → Preview →
Try save/reload. Only Prepare was approved on that live workspace.
[Exact live evidence](live-chatgpt-plan-film-practice-log.md#corrected-exact-build-live-pass)

## Guarded archive Delete and earlier product stages

| Scope | Result |
| --- | --- |
| Cumulative guarded Delete, unchanged release | **PASS.** Named Cancel, wrong receipt and stale archive refusal, warm confirmation to pending, sibling transcript intact, no target markers after cold restart and occurrence 2 unchanged. Actual browser at 1200 and 390 pixels. |
| Cumulative guarded Delete after generated selection | **PASS.** A fictional Daily Reset candidate was built and selected through its governed approval. After cold Delete settlement the exact generated release remained at occurrence 3. Sibling content, native file identity and Owner/Group/DACL were retained and checked target markers were gone. |
| Cumulative guarded Delete with crash before compaction | **PASS.** The disposable child stopped after the pending fence and before VACUUM. A fresh process opened no recovery routes, compacted the store, retained the sibling and selection, and removed all checked target markers. |
| Stage 0 and Stage 1 scoped inheritance | **PASS** for native workspace/provider setup and actual YAML Conversation Send, exact displayed Stop, next-turn model selection, first-message Save and same-chat nested versions, archived checkout and restart, ordered approved summaries and exclusion from stored conversation. Combined owner-mode browser evidence covers real Settings, catalog choices, an ordinary reply through the intercepted selected route, and a warm conversation after Builder disable. Earlier-version scenarios ran their focused installed host fixtures on the current checkout. Combined wire Thinking results are reused with their exact configured route limits. [Thinking receipts](stage04-review-readiness.md#reproduced-windows-boundary) |
| Stage 2 scheduled extensions | **PASS** for the installed separate Stage 2 host using the final checkout and pins. The real host timer dispatched Daily Brief and Scheduled Job Check from a controlled clock. The product fixture covered manual/chat execution, no duplicate occurrence, pause, upgrade, disable/re-enable, removal and restart with data retained. The cumulative browser showed both entries and mounted their declarations. A scheduled clock tick in the cumulative owner launcher was outside the tested scope. |
| Stage 3 Scene Review | **PASS** at the cumulative launcher for opening Scene Review, disabling and enabling it through shared Settings, return to the same chat, retained unsent draft, and the previously hidden surface available again. Tools and Skills were verified at 390 pixels in the same fixture, with distinct SDK functions for tools-only and skills-only and none for Reviewer. Separate current-source Stage 3 proof exercised mounted Stop, revision publication and browser tests for unsaved brief recovery and explicit Save. The latter’s first re-enable assertion expired at five seconds under concurrent load. A repeat with HTTP status capture recorded Disable and re-enable both 200 and the full keyboard walkthrough passed. |
| Legacy Stage 2 guarded transition | **PASS, 1/1** after moving disposable workspace removal into a separate awaited test cleanup hook with Windows lock retries. The original source test stopped during immediate directory removal with EPERM. The final fixture passed the same selected-release, stale confirmation, branch retention and fresh-process deletion recovery assertions on the same product code. |
| Legacy Stage 2 guarded product remount | **HELD** for the legacy standalone post-upgrade remount. Its initial package selection, delete-confirmation fence, manual and chat Daily Brief runs, and cancellation settled in the progress-instrumented run. After approving the Daily Brief 1.1.0 upgrade it closed and started the next legacy remount, then exceeded the 55-second fixture deadline. The earlier uninstrumented suite reported a locked SQLite shared-memory file during cleanup. The final upgraded state on this separate legacy host remains unverified. Combined Stage 4 browser/guarded Delete and the installed scheduler checks passed in their stated scopes. |

The focused native regression set passed 17/17 with zero skips. The
Scene Review fixture change waits for the Extensions list or its detail
navigation before operating it. Its first added combined browser check
tried the detail-only Back button before the list finished mounting. This
was corrected in the fixture and the complete combined check passed.

## Reproduce with the pinned Windows inputs

Use the exact review checkout. Set `$node`, `$worker` and
`TORI_BUILDER_PROOF_CHROMIUM` to the pinned Windows executables and worker
directory. Put the existing Playwright 1.56.0 Python packages on the
fixture’s Python path. The guarded Delete script reads the compiled
`var/browser-build` directory. The authoring and lifecycle commands below
use synthetic credentials and intercepted transport or the installed
deterministic fixture. Run browser and native worker fixtures serially if
device load prevents a fixture from settling.

```powershell
& $node scripts/verify-stage02-package-pins.mjs vendor/stage02/manifest.json package-lock.json
$env:TORI_STAGE04_WINDOWS_WORKER = $worker
& $node --disable-warning=ExperimentalWarning --test test/stage04/builder.test.mts
& $node --disable-warning=ExperimentalWarning test/host/stage04-provider-inspection.proof.mts var/browser-build $worker
& $node --disable-warning=ExperimentalWarning test/host/stage04-provider-route-parity.proof.mts integrated browser-lifecycle var/browser-build $worker --owner-catalog
& $node --disable-warning=ExperimentalWarning test/host/stage04-provider-route-parity.proof.mts integrated chat-access var/browser-build $worker --owner-catalog
& $node --disable-warning=ExperimentalWarning test/host/stage04-guarded-delete.proof.mts $worker
& $node --disable-warning=ExperimentalWarning test/host/stage04-guarded-delete.proof.mts $worker --after-generated-selection
& $node --disable-warning=ExperimentalWarning test/host/stage04-guarded-delete.proof.mts $worker --crash-before-compaction
& $node --disable-warning=ExperimentalWarning --test --test-concurrency=1 test/host/native-conversation-integration.test.mts test/host/inline-native-version-review.test.mts test/host/ordered-thinking-retention.test.ts test/host/stage02-native-mount.test.mts test/extensions/scheduled-job-check.test.mts test/host/stage03-scene-review-gate2.test.mts test/host/scene-review-runtime.test.mts test/host/provider-capabilities.test.mts
& $node --disable-warning=ExperimentalWarning --test --test-concurrency=1 --test-timeout=120000 test/host/stage02-product-integration.proof.mts test/host/stage02-installed-extensions.proof.mts test/host/stage02-schedule-journal.test.mts
& $node --disable-warning=ExperimentalWarning --test --test-timeout=60000 test/host/stage02-guarded-transition.proof.mts
python test/browser/stage03-ui/test_scene_toggle_draft.py --assets var/browser-build --chromium $env:TORI_BUILDER_PROOF_CHROMIUM --node $node
```

## Review disposition

TORIS4-006 and TORIS4-007 have sufficient evidence for their scoped reviews.
TORIS4-008 and TORIS4-009 have passing exact Windows Healer and live Builder
evidence respectively, and remain in their Work dependency order. TORIS4-010
and TORIS4-001 require the independent final verdict and separate owner
acceptance. GLM tool-bearing public Thinking stays held for an eligible exact
route and display contract. No live provider retest or release decision was
part of this continuation.
