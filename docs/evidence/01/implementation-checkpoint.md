# Stage 01 implementation checkpoint

Status: **in progress; no Stage 01 pass yet**.

## Exact framework and local data

- GitHub Tori baseline: `0f28173e343e9305efdf477c85e54bcad55c082b` (Stage 00 closure).
- VICT candidate: `c74be1da1c9ae1ea4c8af57d021c9e9653fed06b`, based on `4bfac02691539cb9f02aef3b7753a1030e99b2cf`.
- Auditable native packages: [artifact manifest](vict-packs.json). The package lock expects the matching archives under the ignored `.local-vict/` directory. Source-only copies of the VICT monorepo, other installed releases, and registry versions with the same version string are not substitutes.
- Node `24.22.3`, npm `11.19.1`; Linux reference package build and separate Windows development check. Never copy provider credentials, host vault keys, local databases, or real messages into the repository.

## Current evidence boundary

The app-owned workspace/session mapping, owner-side settings, protected credential vault, and Tori-to-VICT admission adapter have synthetic Node tests. The host binds an authenticated actor's session and exact selected native assembly before any model execution. The browser consumes a projection, not credentials or provider settings internals.

The installed-profile fixture checks the native Foundry composite and selected release evidence, not an actual browser conversation. It does not qualify live providers, native effect teardown, provider-approved reasoning capture, or browser cancellation.

## Qualification still required

Connect the ordinary browser surface to the selected host. Prove persisted history and provider/model switching, two independently scoped overlapping runs, one real tool path and selective Stop, restart, strict reasoning display eligibility and transcript/log/privacy fences, legacy stream compatibility, and independent review on the exact install. Leave pending gates open rather than upgrading fixture tests to live evidence.

## MyTingkap development verification

The exact locked install succeeded on Windows with 419 packages and 255 MiB free afterward. Sixteen app-owned fixture tests passed. The installed VICT Foundry composite built the two declared profiles, published one graph-free release and matched the native App Inspector assembly.

The stock-VICT Svelte production bundle built and a real in-app browser reached the Tori screen. With no host port injected, the screen correctly reports Workspace not connected; no live message, provider summary or Stop was exercised. The programmed model/activation/connection adapter imports from the exact installed Mastra package; actual transport and twice-live-provider proof remain open.

## Connected offline browser checkpoint

On MyTingkap, the same-origin local preview admitted a synthetic message through the installed VICT runtime, displayed the deterministic response and completed run, and kept that message out of the second conversation. This preview uses no provider credentials, network model or tools. Its loopback bootstrap is single-use and creates a private browser session. The 23-test combined app suite passed, including restart persistence, cross-session isolation, and mismatched Stop rejection.

This does not close Stage 01. Normal provider-backed chat, model switching, governed effects, permitted live summaries and browser Stop are not qualified by this run. Live testing requires a provider route and credential permitted for this application; a coding-tool subscription is not assumed to authorize a standalone app.

The offline overlap test waits until both declared profiles enter the actual Mastra model concurrently. Stopping the selected workspace cancels its native model signal, leaves the other model signal active, and produces no assistant answer in the cancelled session. The other workspace completes normally. This is deterministic partial evidence for 01.4, not a live-provider or browser Stop pass.

The MyTingkap in-app browser also exercised the visible Stop button on the active synthetic run. The run showed Run cancelled and no fixture answer. Switching to the Reviewer conversation and sending a new message returned a reply and Run completed. Reproduce with the synthetic launcher and its optional --exercise-stop argument. This is browser cancellation of a synthetic model only; 01.7 remains open.

The MyTingkap in-app browser verified overlapping runs from a single tab. Selectors now remain available after admission. Started the first run, switched to Reviewer and confirmed first-run text was absent, started the Reviewer run, returned to the still-active first run and stopped it. On returning to Reviewer its Stop control was still visible; it then completed and showed only its own message and reply. The production browser bundle built against the locked packs. This remains offline evidence.

An authenticated, no-store owner endpoint can now read and save the initial agent instruction draft. The connected local tests verified origin/cookie checks, rejection of extra fields, stale-write protection, and absence from the conversation projection. This verifies the storage and transport only; the Environment editor and applying selected instructions to a real turn are still open. No provider settings or credentials are exposed by this route.

## Owner instructions browser checkpoint

The Environment screen stays separate from Conversation. It uses the installed VICT catalog buttons and a labeled browser textarea for this multiline draft field; the pinned base catalog did not expose a multiline text field. The draft reads and saves through the narrow, authenticated local endpoint only after opening Environment. It is not sent in the workspace projection and does not activate an instructions revision or edit a live model.

The installed production bundle on MyTingkap passed an in-app browser save and page reload with fictional text. With the editor open in two tabs, a newer revision saved successfully. The older tab's save was rejected without clearing its edits or replacing the newer text. The explicit discard-and-reload action restored the newer saved revision. The desktop layout and draft-only label were visually inspected. This is partial 01.2 evidence: provider controls and binding owner instructions to the next eligible turn are not yet verified.

The full app-owned suite passed 24/24 (Node 24.22.3, serial discovery under test); Vite production build passed. No model credential or provider was used in this proof.

## ChatGPT subscription route check

The owner requested a live development test using ChatGPT plan allowance. The installed Mastra Core 1.64.0 registry returns true for openai (OPENAI_API_KEY) and false for openai-codex and chatgpt. The current Tori executor calls the installed VICT prepareMastraRouterModelFactory, which requires this registry and a protected API-key credential. No subscription-specific implementation was found in the inspected VICT Foundation, CF03, CF02 or Studio checkout heads. VICT does already expose the native Mastra modelFactory seam, used by the installed synthetic fixture. Do not replace the governed turn service or run a second coding-agent loop to pass the Tori test.

[Mastra Code ACP](https://mastra.ai/reference/code-sdk/acp-server) separately documents openai-codex subscription authentication. [OpenAI's local app integration](https://developers.openai.com/siwc/token-sharing-open-source) documents direct, separately consented ChatGPT plan access to Responses. For a Tori integration, pair a server-side, app-specific consented connection with a model factory bound to the exact VICT activation and provider/model selection. Follow the [preview restrictions](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations), including streaming, no provider storage, and filtering unsupported request fields. Keep account tokens out of the browser and receipts. Retain VICT cancellation and audit. Confirm actual plan eligibility and supported reasoning after consent. Do not reuse the user's global Codex login or assume a valid account automatically grants inference.

The official development-kit source was inspected at 0a36fefeb913055c8c7a1a29b63d82b96b2e841a in ignored local scratch. Its license is noncommercial; it has not been added to Tori's dependencies. No authenticated request was made. This remains a route investigation, not a Stage 01 pass.

## ChatGPT plan local qualification implementation

Added a separate opt-in local development launcher, not an alternate runtime or a production deployment. Build the existing browser assets, then run scripts/preview-chatgpt-plan.ts with --local-chatgpt-plan-qualification on the pinned Node runtime. Its one-use loopback handoff opens official OpenAI consent; the narrowly scoped callback validates state, PKCE, signed identity and plan-use permission. The launcher reads the account model catalog and binds a listed test model through the existing VICT native assembly, AgentTurnService and Mastra modelFactory. It never reads global Codex credentials or falls back to an API key. The access token stays in process memory for the short qualification window; persistent settings and refresh are out of scope.

The installed package handled a complete ChatGPT-plan-shaped request and reply using a synthetic HTTP stream, recorded the exact model on the native turn and persisted only expected conversation messages. Token/auth failure, cancellation, endpoint and payload filtering were covered in focused tests. Full test suite: 35 passed. This verifies no paid or live model use. Live consent and response, model switching, governed tools, reasoning display and production connection management remain unqualified. The qualifying launcher is text-only, single model and workspace profile, and never displays reasoning content.

## Offline reasoning display checkpoint

The workspace now consumes approved reasoning through a per-connection transient event channel powered by the installed VICT AgentReasoningLiveHub, separate from workspace snapshots, conversation history and v1. The browser hands only the selected live segment to the existing VICT Reasoning component; it clears it on Stop, turn change or disconnect. The opt-in synthetic launcher flag --exercise-reasoning publishes two explicitly fictional summary deltas during a native fixture turn. The real ChatGPT plan lane does not enable that source or expose unclassified provider events.

Verified on MyTingkap: 41 Node tests passed, including the real installed VICT native fixture with two synthetic deltas on the authenticated browser endpoint and Stop; denied readers, orphan/old text, reconnect without replay, and absence from workspace snapshots. Vite production build passed. No live provider call and no interactive reasoning preview inspection in this checkpoint. The packed native Mastra projection helper exists internally but is not a public export and no installed provider-approved producer is connected; do not deep-import it. Qualify the public native producer before any live reasoning claim.

## Offline Send retry verification

The conversation sends a stable request ID with its selected session. On an unconfirmed reply, retrying retains the same ID; the local server refuses a mismatched selected session and VICT handles the durable identity. The authenticated browser endpoint test discarded the first acknowledgement, retried, and still read one message and one reply. The native turn test re-used the request during execution and after reopening SQLite: one turn, one model dispatch, and conflicts for a changed payload or another thread. Eight focused regressions and the Vite build passed on MyTingkap. This is offline evidence for part of 01.5, not live provider or complete Stage 01 approval.

## Offline tool authority verification

The installed VICT Mastra adapter and AgentTurnService executed one harmless synthetic read with a narrow effective grant. The controller's in-memory receipt was already claimed when the read began, then completed once with the exact actor, turn, capability and revision; the argument was absent from that receipt. The native stream recorded one tool completion. A second declared but ungranted read was not exposed in the executor and produced no invocation or receipt. Focused fixture verified on MyTingkap; this is not a production capability, live browser tool call, or proof of durable storage for that specific in-memory tool receipt.

## First ChatGPT plan attempt on MyTingkap

The owner completed official sign-in. The local launcher verified the consent and read the account model catalog. The redirect from OpenAI initially hit the workspace host's cross-site guard; reopening the unconsumed one-use workspace entry as a normal local navigation recovered the consent without another sign-in. Browser Send admitted one real turn on the ChatGPT-plan route with gpt-6.2-sol. The VICT receipt ended failed with no assistant reply, and the old ephemeral test process was closed. This is live sign-in and admission evidence only, not live inference success.

The next launcher breaks the redirect chain on a one-use local confirmation page with an explicit Open Tori link. The cross-site rejection and strict session cookie are unchanged. Local tests prove the expected same-site entry and preserved denial. The next live rerun can distinguish failure before dispatch, an HTTP status, or a rejected stream using enum-only diagnostic codes, never provider error bodies or secrets.


## Live sign-in return verified; provider stream not yet qualified

On MyTingkap, the owner approved Tori's app-specific ChatGPT plan sign-in. The launcher logged verified consent. The local confirmation page opened the actual Tori workspace without INVALID_ORIGIN; the browser submitted one benign message. VICT admitted the turn; the native Mastra path dispatched it. The browser showed Response failed without an assistant answer. The transport logged HTTP 200 on its non-stream rejection path, not on its successful event-stream path. The provider reply format was not classified by that running build. This is neither a live reply nor a Stage 01 pass.

The next build distinguishes missing body, JSON, HTML, missing media type and other non-stream replies, plus a fixed allowlist of failure categories inside streams. Unit tests prove the diagnostic excludes arbitrary code, provider text and credentials. It does not accept a non-stream response, switch providers, persist account credentials or use API billing. Compare the result with the official signed-in streaming contract before another qualification attempt.


## Tracked declaration, native inspection and recovery

On MyTingkap, the offline preview compiles the tracked Foundry-authored app YAML and two profile modules. Inspection matches stamped source, selected native release and both activation identities to actual offline turn receipts. The in-app browser submitted a message and displayed an explicitly synthetic reply; its authenticated inspection endpoint then reported the current two-profile native assembly. The browser UI remains outside the declaration inspection and is reported as not observed. The single-route ephemeral ChatGPT-plan preview remains separate; no App Map redesign, production change or live-provider pass.

Two native recovery tests passed independently: disjoint offline turns overlap, a foreign actor is denied and Stop cancels only the selected session; both histories and terminal evidence survive SQLite reopen. A completed read's attributed receipt survives reopen and a read stopped after starting retains outcome_unknown, not invented completion. A separate packed Mastra shutdown race can still log CLIENT_CLOSED during background workflow snapshot deletion. Investigate the public flush/drain boundary before declaring teardown clean.

See [Stage 01 immutable execution variants](../../architecture/STAGE-01-EXECUTION-VARIANTS.md) for the remaining provider/model and applied instruction seam. It is not implemented by the draft editor. Both live model identity and approved live reasoning remain gate requirements.


## Applied instruction storage and next acceptance boundaries

The owner settings port now distinguishes saving a draft from explicitly applying it. Applying writes the current revision and append-only private instruction artifact in the same SQLite transaction. The next-turn resolver reads only the applied revision; earlier revisions are recoverable, workspace-scoped and checksum-checked. The settings view does not reveal prior prompt bytes. The running app does not yet expose Apply or bind this revision to a native activation. The full offline suite at this settings checkpoint passed 52 tests.

Safe provider diagnostics now distinguish an accepted event stream and first text from verified completion, explicit incomplete, recognized provider failure, or early stream end. Seven focused tests passed. Diagnostics do not record model output or provider payloads. The request still uses the same app-specific consent for current catalog slug and the official streaming Responses endpoint. No consent, external request or live result was added in this checkpoint.

Two pinned package checks identified the next upstream work. For native UI, the public DocumentHost and stock AI transcript and prompt input implementations exist, but standalone Node Foundry cannot load the current authoring exports: they resolve to TypeScript shipped under node_modules and transitively import Svelte. Add one compiled metadata-only public entry from the same canonical descriptors. Then compile the actual Conversation module, dispatch explicit authorized typed native Send and Stop actions to the existing VICT agent service, and prove the exact release in a browser. Local presentation actions cannot substitute for governed effects.

For reasoning, the pinned VICT package contains an internal projector but no producer is wired from the native executor. Generic Mastra reasoning can be assembled into message parts, so filtering only VICT-ledger events is insufficient. Qualify a trusted exact provider/model/endpoint binding that transmits only display-approved transient data before generic message assembly, checks Stop and existing authorization, and proves no retention in the actual stores and trace. No public producer or eligible live stream is proven yet.

The opt-in Mastra shutdown probe repeatedly showed that public productAgent.flush can return with workflow cleanup still pending. Do not treat it as a storage-drain barrier. Require a supported completion boundary and a positive shutdown test before resolving the race.

## Single execution settings path

Removed the unused settings resolver that could hand a saved draft to an eventual execution caller. The one remaining resolver returns the explicitly applied private instruction snapshot, or preserves the mounted instructions when no snapshot has been applied. It freezes the exact model choice and its tool subset. Seven focused owner settings and product-state tests passed, and all 53 offline tests passed on Node 24.22.3 against the existing installed VICT candidate on MyTingkap. The native activation seam and owner-visible Apply remain unproven. No live request or stage closure was added.

## Native chat and summary framework checkpoints

- VICT source commit 5c2fe1c exports a compiled metadata-only catalogue from the same canonical stock transcript, prompt input, reasoning and tool descriptors used by the browser. An isolated archive imported in plain Node 24.22.3 and matched all four pinned descriptor digests. The archive reuses the pinned CSS bytes; this is not a clean full build install or a running native Tori screen. Use Foundry composite to compile and mount the actual Conversation with DocumentHost and governed Send/Stop next.
- VICT source commit 8fe5748 adds an optional transient, summary-only producer on the admitted Mastra execution path. Three source tests used the installed pinned dependencies. The synthetic native turn emitted two approved updates; the summary stayed out of the durable v1 ledger, Mastra messages and sanitized logs. Scoped Stop and denied cross-run subscription were exercised. No live route is enabled, and this is not packed-app or tracing-exporter acceptance.
- Tori commit e3df48b classifies a bounded JSON error envelope with a fixed vocabulary, in addition to streamed plan errors. Nine focused synthetic transport tests passed. The documented route uses the signed-in account catalogue and streaming Responses request; no fallback, automatic retry, billing change or further live call happened. [OpenAI error contract](https://developers.openai.com/siwc/token-sharing-open-source/errors-and-recovery#structured-responses-errors).

Stage 01 remains open. Integrate the verified VICT releases into Tori rather than replacing packages ad hoc. The next owner-present live diagnostic is one benign browser Send through the updated exact VICT Mastra path, then distinguish a completed response from a documented restriction. A successful first reply does not close the independent model switch, concurrency, tool, live summary or browser cancellation checks.

## First completed live reply

On MyTingkap the first approved retry authenticated and reached VICT Mastra but returned HTTP 200 with a body and no Content-Type. The old adapter rejected it before reading events. Tori c21a5fe accepts only valid event framing, the exact requested model and a completed response on that same fixed route when MIME is absent. Untyped malformed bodies remain rejected. Eleven transport tests passed.

With fresh app-specific consent, the in-app browser sent one benign message in that build. The actual reply was visible as an assistant message, with Response complete and VICT Run completed. The server verified the untyped event stream, first text and completed response. No API-key billing or fallback route was used. This proves one live reply on the qualification build, not Stage 01 closure.

Keep the user experience to sign in and chat. Treat the custom transport as qualification-only; prefer a supported installed Mastra provider and its maintained stream parser for product integration. The current VICT router takes an API-key credential, and no app-specific ChatGPT login implementation was found in the local framework packages. Check the exact SDK boundary for accepting the existing approved login before making further transport changes. The distinct live models, isolation under live overlap, and browser reasoning and Stop proofs are still pending.

### Existing Mastra provider check

The pinned @mastra/core 1.64.0 OpenAI router was tested using an inert bearer marker and an intercepted request, with zero network requests. It used the documented public /v1/responses route, the exact selected model slug, developer instructions, store:false and stream:true. Its built-in decoder accepted headerless synthetic SSE and produced the text and successful terminal event. The direct model constructor accepted the account slug even though the static public OpenAI/API-key catalog does not list that slug. Preserve owner consent and account-catalog selection; never substitute a server API key.

Two constraints must be qualified before replacing the temporary adapter: the installed OpenAI provider automatically requests reasoning.encrypted_content for this stateless model, and it exposes a response with a different model plus a partial text stream unless the caller enforces the binding and completion. It returns finish reason other on abrupt EOF. Use the native parser, not another parser in Tori; keep only the narrow VICT request/identity/terminal checks required to preserve the approved route, privacy and truthful receipts. Native provider live verification is still pending.

### Native decoder through Tori's admitted turn

VICT source b8d56cc runs the installed Mastra OpenAI decoder, with a text-only qualification boundary that discards generic reasoning before the message assembler, verifies model identity and rejects a truncated finish. No second SSE parser is added. The focused mocked Responses regression passed. A separate end-to-end synthetic turn using that exact framework source and Tori's installed VICT control/runtime/Mastra dependencies dispatched once to the intercepted public Responses route, produced a completed receipt, and reopened the reply from ordinary Tori history. The private reasoning canary and synthetic credential were absent from receipt and visible history. No network request was made in those two checks.

The working browser live proof still refers to c21a5fe, not this new source. Pack the native change and use it in the existing approved sign-in launcher for the next live run. Keep the running proof unchanged until the replacement is verified. Same-session distinct models, live overlap and display-approved browser reasoning/Stop remain open; no Stage 02 or publication.

### Resumed Stage 01: packed native decoder, model selection seam, and capacity

- VICT 50715ebd07bc0ab0c5a78463d0d2d847876c1b60 compiled the complete Mastra package from the pinned Git source with cached TypeScript 6.0.3 on Node 24.22.3. Packed offline; SHA-512 480840d9244aa0c85b8e6d912cdafb4a0f75f7ec4f314236c256941d1e821774b26ff8b301aeac28d6f63685e76c7d2793943b9d1f4375b24028b2d2e8878298.
- The archive was integrity-checked, extracted as the public package into an isolated local Tori consumer, and resolved its already installed pinned dependencies from the parent checkout. One synthetic admitted turn used the packaged native decoder and completed with exact reply/history and no private canary in public history/receipt. This is not a full clean dependency install or a live test. The explicit local native qualifier selects the public export and refuses to start with an older package. Existing live evidence remains the earlier temporary decoder.
- Derived immutable VICT activations now have a trusted admission seam. Nine offline tests proved model identity, stale settings denial, connection rotation, inherited authority subset and reconstruction against exact private snapshots. The production Environment does not invoke this seam yet; same-session live switching is not proven.
- The Foundry draft compiled two stock controls and typed Send/Stop bindings with exact UI metadata. Missing descriptor, missing capability and wrong payload were refused. The draft is not in the published app manifest; normal UI action dispatch is not wired.
- Tracked native agent profiles use the VICT v2 until-completion-or-cancel policy. Tests delivered a prompt beyond the former 8,000-character gate and recovered exact history; ordinary local HTTP retains one explicit byte safety boundary and no longer duplicates semantic character caps. Long workspace replies now stream intact through backpressure and reconnect in twelve targeted tests. The separate VICT remote command ingress, inherited numeric optional policies and final native browser layout require separate review before D11 closes.

Do not initiate another standalone sign-in test. Finish the native view and real owner selection, then qualify two concrete live models against one product candidate. Keep compatible old clients, privacy and independent closure in the gate.

### 2026-12-07: installed native Conversation, offline evidence

- Local VICT application commit 69fa6ec added graph-free, declared agent actions. Its normal package build succeeded and 11 tests passed, including workflow/mutation regressions. The installed application archive SHA-512 is 1d6fa24859911b61d953e3fdda6914890f2d64cd1dff54e45f6a5226d1b16a93465d9c803bdb58d9e42737828452564851fcf9499aec70f05e7c0c4a79f3ab80.
- The candidate composes the checked-in native candidate manifest and existing profile and Conversation modules, validates the exact stocks via the packed metadata export, and mounts one VICT release. Only authenticated native Send and exact-run Stop are available on the native-required workspace. Contract/transport/projection suite: 12 passed. Integrated installed-release synthetic tests: 2 passed (one completed reply without duplicate admission and one exact-run cancellation). No dummy workflow or custom replacement UI.
- The ordinary browser bundle was built (1,474 modules). In the MyTingkap in-app browser, the stock composer sent one synthetic turn and Stop displayed Response stopped / Run cancelled. In the separate Reviewer conversation, the stock composer rendered the deterministic reply and Response complete / Run completed. This browser run used the native application archive, pinned native Mastra archive and exact metadata archive over the existing pinned dependency set. It is not a clean dependency-install proof.
- Local commit e688d64 verified two synthetic model identities in the same conversation across a restart and no duplicate dispatch. That is a separate qualification, not yet the live model selector in the native Conversation candidate.
- Stage 01 remains open. The existing initial ChatGPT-plan response and these offline checks are not a live test of the updated candidate. Remaining: approved live model selection, same-conversation live switches and overlapping runs, permitted live summaries and exact Stop, independent verification and closure. No new owner login, provider call, push, merge or deployment was made for this milestone.

### 2026-12-07: real browser control and same-thread model switching with synthetic providers

- The real stock Environment selector switched from one explicitly labeled synthetic model to the other in the MyTingkap in-app browser. Both completed messages appeared in the same Conversation; no sign-in or provider calls were made. The installed synthetic model-switch regression also verifies the same release, conversation and history after a host restart, with each model dispatched exactly once.
- Added the consent-scoped model selector and the explicit native Conversation mode on the existing local ChatGPT plan launcher. One OAuth consent creates only one connection. Two models listed by that grant are not evidence of two independent approved provider connections. No new consent was requested and this launcher mode has not been tested against the live provider.
- Foundation 232ac70 fixes the pinned Mastra Stop/shutdown race. The prior adapter failed the held-delete regression; the corrected adapter passed TypeScript and actual Vitest, quietly drained both pending SQLite deletes, and did not display late output. Tori now uses the public prepared agent lifecycle before closing storage. The new local Mastra archive SHA-512 is 79f0212d6e1c43c55893d70b10b8b9aad3f4abd16ed595758650b532c4fa0ddd6c7243d1b94f3ecb3f0f8580961bb477778adcf8ea1a18b44913778aed1b3860.
- Nine focused package-backed tests passed (native Send and Stop, same-thread model switch/restart and protected scope, governed effect restart, selection policy), as did thirteen focused browser transport/local HTTP/projection tests. These runs consumed hash-pinned package overlays and inherited workspace dependencies; they are not a clean-install or independent Stage 01 closure.
- Remains open: applied provider settings lifecycle and instructions on the candidate; two distinct approved live provider connections, genuine model replies, live overlap, display-approved native summary/Stop, final D11 capacity reconciliation, clean package installation and independent Stage 01 review. No new stage, publication, merge or deployment.

### 2026-12-07: default-off native provider-summary candidate

- Foundation d4136c0 adds a default-off native Mastra hook for the candidate gpt-6.2-sol route. The installed Responses decoder must report the exact model and match a provider summary event to its typed delta. Unknown, private, encrypted and generic reasoning parts do not enter the normal Mastra message stream. Five focused Foundation tests passed, including exact matched summary and negative cases.
- The new Mastra archive SHA-512 is 068d8cafdf72af315dde9e47c95785d4a74557a24b08b67a35dc7c2282edf6f34c7946f7545b304ec76c2cad8ffea3a17db824bbcc71c37dbf21813505279773. The same VICT application and stock UI archive hashes above were reused.
- A packed regression ran 27 tests successfully. Its scoped Tori-side synthetic producer delivered two live-only fragments to the right workspace, refused a foreign turn, and stored only the final answer. Reconnect, Stop, long output, selection and effect recovery were included. The native and legacy workspace projection tests also preserved 70 tool receipts after removal of the silent 64-row cutoff. No real provider request or sign-in happened in this round.
- The explicit native summary qualification mode reuses the existing local sign-in and installed provider decoder. It is not enabled by default and does not certify that this grant returns live summaries. Do not count general public Responses documentation as exact live eligibility.
- [Current evidence checklist](stage01-checklist.md). Stage 01 remains open for live, settings, clean-install, capacity and independent review criteria.

- A separate reviewer repeated seven exact pinned offline tests on MyTingkap. The suite passed and the reviewer found no issue in the browser-session, thread, turn and stream authorization chain, registration race, reconnect/Stop fencing, or history exclusion. A very short summary that ends before a live subscriber attaches is deliberately not replayed. This does not qualify any real provider event.

### 2026-12-07: integrated live qualification on MyTingkap

- One fresh app-specific owner consent returned TORI_PLAN_CONSENT_VERIFIED. The in-app browser used the exact local opt-in native summary build with the previously recorded package hashes; no API-key fallback or former decoder was used.
- The first live reply and the follow-up completed in the same conversation, with the model chooser switching from gpt-6.2-sol to gpt-6.1-sol. The follow-up referenced the prior answer. A third reply completed after returning to the summary-capable candidate route. Browser reload still showed all three replies. This is one approved provider connection and a browser reload, not a second connection or a live server restart.
- A separate running turn was stopped through the stock composer; the browser displayed Response stopped and Run cancelled. No provider-summary disclosure was observed during the live checks. This does not establish whether none was emitted or one was missed transiently. The live summary and summary-active Stop checks remain open.
- In live Environment, the model picker worked; the instructions draft panel showed a load error. Stage 01 remains open. No credentials, short-lived URLs or test contents are retained in this evidence.

### 2026-12-07: Environment and final-verification follow-through

- The live launcher was missing the private instructions endpoint. It now mounts the existing runtime port. The Environment can load and save the draft separately from explicitly applying it; stale Apply is refused. An applied instructions revision is pinned into the next native activation. An unapplied later draft does not change that activation. The package-backed synthetic test verified the exact text reaching Mastra and the applied revision surviving a reopen. The previous live browser session was not changed and this fix has not been reverified with a provider.
- Exact package-backed transport and integration rerun: 16 passed. Separate offline subprocess recovery: 3 distinct PIDs reopened the same private store, preserved settlements and receipts, and did not redispatch on startup or identical-key retry. This is not a live host restart. The browser can now explain a 413 without shortening or clearing the draft. Approved reasoning preserves the full valid 16,384-unit segment instead of silently cutting at 16,000; an interruption is shown as incomplete.
- Foundation c7eafb3 adds optional, immutable reason codes and counts for exact summary qualification. Tori logs those fields only in the explicit qualification mode. The archive in candidate-packs.json was built and tested locally. No live credentials or provider calls were used for this revision.
- Clean-install preflight verified all 14 local archives and confirmed matching dependency metadata for the three exact candidate replacements. The active lock is untouched. For a true clean run, stage only tracked source and exact packs on an authorized local volume with at least 1 GiB free, under the original .local-vict basenames. From the original checkout run scripts/verify-clean-candidate-lock.mjs with the exact three archives and --write-new-lock pointing to the new staging package-lock.json. Use the pinned Node and npm with npm ci --offline --no-audit --no-fund, retain native platform optionals and normal lifecycle scripts, and verify installed resolution and test/build without module loader overrides or shared node_modules. Do not copy live var data or secrets. MyTingkap had approximately 167 MiB free at the audit versus approximately 346 MiB occupied by existing dependencies alone. Clean installation was not started.
- Still open: independent approved second provider connection, overlapping live runs, real host restart with live history, live summary provenance/render/Stop, remaining release and settings evidence and formal Stage 01 approval. One ChatGPT grant cannot satisfy the separate-connection requirement.

### 2026-12-07: owner-configured provider proof

- In the MyTingkap browser, a clean synthetic workspace had no default with Send disabled. Using Environment only, the test added a masked fixture credential, enabled and tested the connection, selected its second model and eligible mode as the default, and received a completed reply from that exact model through VICT/Mastra. This was offline; no live provider request was made. Focused host/package tests and browser transport tests verified stale-write rejection, sanitized responses and reopening the stored default. The browser bundle compiled. Ordinary live adapter configuration and sign-in through the same Environment remain unverified.

### 2026-12-07: installed-package completion policy

- Tori's native governance harness, using the pinned VICT/Mastra package overlay, completed a deterministic 66-call chain under the ordinary until-completion-or-cancel policy. All 66 occurrences had distinct, correctly attributed in-turn receipts in the test control store and 66 successful stream events; none failed. The same test denied an ungranted read. This is offline and does not establish independent Stop on this long sequence, clean installation, or owner-configured finite budget exhaustion. It ran via Node 24.22.3, --test test/host/native-governed-tool.test.ts, with the exact candidate --import package selector.

### 2026-12-07: clean Windows consumer

- Fresh tracked source at 0202337 with the 14 hash-verified VICT archives. Node 24.22.3, npm 10.9.2, Windows x64. The pinned lock lacked two optional runed peer entries for zod 4.6.7. npm package-lock-only isolated their exact placements and integrity; no versions or hashes in existing entries changed. The original baseline hashes and candidate substitution manifest remain separate. Candidate lock SHA-256: 6c7b0b3aa4d49b6b7b20bcf24a659507e5878ba6a9de98e08a9cbef57a1ae19f.
- A fresh npm ci with registry fetches for uncached public lockfile packages installed 421 packages with normal lifecycle scripts. Application, Mastra, UI AI and SQLite resolved inside the isolated installation with no loader hooks or shared node_modules. Nine offline integration, workspace transport, provider settings, tool-governance and restart tests passed. Vite compiled 1,479 modules with a bundle-size advisory. This is the Windows proof, not the required Linux x64 result or live connection qualification.

### 2026-12-07: canonical Linux clean consumer

- MyTingkap Ubuntu 24.04 / Linux x64, Node v24.22.3 verified against its official SHA-256 manifest and npm 11.19.1. Fresh tracked source at 0202337 was installed using exactly the candidate lock described above, 14 pinned archives, a fresh npm cache, and normal postinstall; 421 packages installed. npm reported a non-blocking install-script allowlist advisory for esbuild and executed the pinned esbuild postinstall. The candidate used no loader and no shared node_modules.
- All nine targeted tests passed (native Conversation Send/Stop, owner-configured synthetic connections, restart and history, governed receipts, and browser transport). The Vite build compiled 1,479 modules with the same non-blocking bundle-size advisory as Windows. This clears the clean-install check for this exact candidate, not independent review, live provider setup or Stage 01 closure.

- The full committed offline suite also passed on the same unmodified canonical install: 84/84 with zero skipped, using Node's test runner with concurrency 2. No live provider was called.

### 2026-12-07: reusable provider dispatch from Environment

- The owner-facing settings now route through a host-installed provider registry into the same native VICT/Mastra executor. An adapter and endpoint cannot be installed from browser input. A selected model is bound to its registered provider and the protected credential read for that exact settings revision; a missing credential or mismatched model does not dispatch. Existing qualification routes were retained for comparison.
- Offline HTTP proof started with no provider selected, rejected a foreign origin and unapproved endpoint, configured two distinct injected providers with the same model IDs, and received responses from both in the same conversation. The second provider switch preserved the installed selection and thread; settings and history survived restart. This does not prove live provider registration, consent, grant expiry handling or sign-in from Environment.

### 2026-12-07: sign-in begins in Environment (offline-qualified)

- The opt-in owner consent candidate opens directly in Tori with an empty provider selection. The MyTingkap in-app browser displayed Connect ChatGPT plan under Environment and Send was disabled until a connection/default exists. No real account or provider was contacted in this check.
- The authenticated control starts the existing app-specific signed consent. The callback verifies the exact outstanding attempt and session, denies the wrong state and replay, keeps the grant in the encrypted credential store, and exposes only allowed model metadata. Manual provider mutations cannot fabricate, edit or rotate a consent-only grant. The simulated end-to-end test saved a grant, selected the permitted model, and got a settled reply through the same native conversation with no restart. The trusted adapter rejects expired credentials and models outside the account's permitted set without using a fallback.
- Fourteen focused offline regressions passed and the browser built (1,478 modules). The qualification launcher uses an ephemeral workspace and does not store a refresh token. Real app-specific sign-in from Environment, account return, live reply, independent second connection, real restart/reauthorization and other Stage 01 checks are still open. The earlier 84-test clean-install proof describes the previous candidate, not these changes.

### 2026-12-07: OpenAI API key in Environment

- The same Tori Environment now offers OpenAI API key separately from ChatGPT-plan sign-in. It starts with no default. Add the connection and select an allowed model, run the model-access test, enable the connection, and choose the model and chat-only mode as the default. The key is stored in the existing encrypted owner vault; no key or credential reference is returned in the browser's settings or chat projection. No browser-provided endpoint, process credential mutation or fallback was added.
- This route uses the installed VICT Mastra router and exact owner-pinned provider/model binding. The connection test checks access to the selected model at OpenAI; it does not attest generation quota or billing. Eight focused regressions passed. The new offline integration entered a synthetic key through the Environment API, exercised the actual Mastra SDK against a stubbed OpenAI Responses transport, stored the completed reply, and reopened the same selection using the same vault key. No live account or secret was used. Vite built 1,478 modules and the actual MyTingkap browser displayed the OpenAI API key choice, model selector and password field.
- The preview is for local development tests and uses a temporary workspace key. Reopening the browser while its host is running is not equivalent to restarting that host. A production-grade key lifecycle, a live owner-supplied API-key reply, and the remaining Stage 01 closure checks are not claimed here.

### 2026-12-07: scoped Stop during sustained governed calls

The exact installed VICT/Mastra package overlay on MyTingkap completed all 66 scheduled governed synthetic reads in a control run. A separate turn was stopped with five completed reads and its sixth model request held pending. The control service accepted cancellation, the model request received abort, five completed read receipts remained, no later reads or final completion event were emitted, and the turn settled as cancelled. Offline fixture proof only; finite owner-budget exhaustion and the real provider checks remain open.

### 2026-12-07: finite tool budget is not enforced by the prepared executor

On the same pinned MyTingkap overlay, a synthetic native governed turn installed the legacy bounded policy with two tool calls and eight model steps. The model requested additional reads. Eight protected effects ran and the turn reported completion instead of a tool-budget failure. The check is retained as an expected-failing regression alongside the passing default and Stop checks. The Foundation prepared executor builds governed tools without connecting the adapter capability budget gate; the bounded stop classification also needs a distinct check. The ordinary until-completion-or-cancel policy is unchanged. No live providers or user data were used.

### 2026-12-07: native tool-budget repair verified

Foundation 29a96c6 connects governed capabilities and helper tools to the same existing turn-local adapter budget. No new product cap or UI control was added. The optional two-call bounds were exercised on two distinct turns: exactly two effects per turn, stable tool-budget failure, and no completed response event. The default 66-call execution, targeted Stop, overlapping runs, model switch after restart, duplicate Send and installed Conversation checks passed against the new offline candidate. Generation and standalone model-step exhaustion are still distinct checks. No live provider or user data were used.

The type-checked local archive is .local-vict/stage01-mastra-budget/victframework-mastra-0.4.0-rc.1.tgz. The SHA-512 is in candidate-packs.json. The exact MyTingkap package overlay is selected with .local-vict/integrated-42dbaa01c4aa4a0bada2e2e9a7fb5468/pin-budget.mjs. No clean install of this updated package has been performed.

### 2026-12-07: model-step limit verification

The local Foundation candidate 69442d0 keeps the existing optional model-step enforcement and reports a stable failure when the final allowed step still needs a continuation. A native offline two-step fixture completed when the answer arrived on step two. The longer tool sequence settled with VICT_AGENT_STEP_LIMIT_EXCEEDED, exactly two completed effects, and no completion event. Eight focused tests passed, including the existing unbounded path, optional tool budget, native Conversation, scoped Stop, retry and model choice. Type-check passed. No live providers were used.

For local overlay runs use pin-steps.mjs and the .local-vict/stage01-mastra-steps archive identified in candidate-packs.json. The archive hash and dependency metadata were verified by the staged lock checker. The full 14-archive preflight did not complete because the baseline UI archive is not the separately pinned authoring archive. Locate or reconstruct the exact authoring archive before final installation; the previously extracted overlay still ran the focused tests. The active lock has not changed.


### 2026-12-09: exact UI archive recovered on MyTingkap

The required stock UI authoring package was recovered byte-for-byte from the npm content-addressed cache, using the SHA-512 already recorded in candidate-packs.json. It exposes and contains the compiled authoring metadata module. The normal baseline UI archive is a different artifact and remains untouched. The recovered archive now lives under .local-vict/stage01-ui-authoring/ beside a separate qualification-package-lock.json (SHA-256 80293A2ECDC6B5F09668F0C20CA7A9376AB45154B7F7DB56D393A8A7213B2261). The existing verify-clean-candidate-lock script passed all 14 archive digests and unchanged candidate dependency metadata. The active project lockfile was not edited.

On application 0152fb9 / Foundation 69442d0, ten focused Windows offline tests passed with the pinned overlay (governed tool budgets, scoped overlap and Stop, durable restart and history export, owner provider selection, and three transient reasoning browser-bridge checks). This is scoped offline evidence, not the clean release or live result. A RAM-backed exploratory Linux install resolved the authoring export without a loader hook, but lacked platform-specific dependencies from the offline cache and is not a clean-build pass. The canonical Linux script uses the exact verified Node 24.22.3 and npm 11.19.1, checks native dependencies, and does not copy live state. Reproduction command is kept with the recovered local artifacts.

Live Stage 01 remains open. The ordinary provider settings qualification launcher still creates a new directory and random vault key for every process, so relaunching it cannot establish real owner restart persistence. The approved-summary projection is wired to the separate live qualification branch, not the ordinary owner-configured provider path. Continue by joining the verified native mechanisms through the normal product entry without a new authentication or streaming engine. Keep the live gate open if the provider will not send display-approved summaries. No credentials, provider calls, push, merge, or deployment were involved in this recovery.


### 2026-12-09: clean candidate and live Settings restart on MyTingkap

- All 14 exact archive hashes and candidate metadata passed. Canonical Ubuntu x64, Node 24.22.3/npm 11.19.1, installed 421 dependencies with no loader or shared dependencies. The Vite build passed. In the first test run two HTTP/browser-contract tests could not find the generated assets; linking the freshly built bundle at their expected var/browser-build path resolved this test setup issue. The full rerun passed 90/90, zero skips.
- The local Windows restart qualification launcher uses the same dedicated workspace and DPAPI CurrentUser-protected vault key across host processes. It refuses to generate a replacement key over existing workspace data. This does not replace the credential vault or modify any ordinary owner workspace. A fresh Windows x64 clean install with the same lock, 421 dependencies, Node 24.22.3/npm 10.9.2 built the product and passed all five selected tests, without loader overrides. A separate two-process check verified the same workspace and two private sessions before any provider sign-in.
- On that clean Windows candidate, the owner authorized the ChatGPT plan from actual Tori Settings. The saved connection started disabled. I enabled it, saved its eligible gpt-6.2-sol model as default, and received a real browser reply. I stopped the host process and launched a new process against the same dedicated workspace. Without a new provider sign-in, the same conversation rendered its earlier exchange and accepted another real reply that recalled the earlier answer. A live connection check for gpt-6.1-sol succeeded without changing the saved default. I then explicitly saved gpt-6.1-sol as the default and got a third real reply in the same chat. This is a **saved default change**, not a one-message override.
- A read-only query of the qualification control database confirmed exactly three completed turn records, one distinct thread, one release and one connection; model sequence gpt-6.2-sol, gpt-6.2-sol, gpt-6.1-sol via openai-chatgpt-plan. The optional Mastra run ID field was not populated and is not claimed as evidence. No chat text, credentials or bootstrap URL were copied out. The browser showed the actual completed responses and the Settings connection result.
- Stage 01 remains open: a second independently authorized live connection, overlapping cross-connection runs and selective Stop, eligible streaming summary in the ordinary owner-configured route, live interruption/retention and independent review. The restart test covers an unexpired app-specific grant, not refresh or reauthorization after expiry. Nothing pushed, merged, or deployed.
