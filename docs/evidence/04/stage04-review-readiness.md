# Stage 4 provider boundary and review readiness

**14 December 2026 MYT.** The exact Windows ChatGPT Plan Film Practice Log
live gate passed on Tori runtime `e2dda29ce7f272e5ec67930562f6bc399f86aa67`.
This follow-up checks GLM Thinking when tools are advertised and reconciles
the review queue. The running signed-in workspace was kept in place.
[Live candidate and receipts](live-chatgpt-plan-film-practice-log.md#corrected-exact-build-live-pass)

## GLM Thinking when tools are present

**Held for user-visible Thinking on the exact GLM tool-bearing route.**
The ordinary requirement is to render supported provider Thinking in order,
persist it on the owning reply, and keep it out of later model context. The
current VICT rule requires a provider-approved public display source. Tool
transport and same-turn continuity have separate contracts.
[Stage 4 revision](../../stages/04-film-practice-log.md#cumulative-review-revisions--14-december-2026-myt) ·
[VICT public AI exposure](https://github.com/radz2291/vict-02/blob/27bba9efb3ed0a8d9f63b414e9904c40a029d94a/docs/studio/AUTHORING-FOUNDATION-AI-EXPOSURE.md)

| Route or evidence | Qualification |
| --- | --- |
| Standard Z.AI Chat Completions, `glm-5.3-flash` | Flash’s model guide recommends `stream` and `tool_stream` together. Streaming Messages identifies `delta.reasoning_content` separately from answer text, and the Thinking Mode example uses that same field to continue a tool turn. Z.AI’s Tool Streaming Output prints raw reasoning with tools advertised on **GLM-5.4** before any continuation. The before-and-after tool example uses **GLM-4.7**, prints the same continuation field, and documents exact retransmission. These are valuable examples of wire delivery and developer-client display. The reviewed contract provides no safe summary event or field subset for Tori’s exact standard Flash tool trajectory. [API introduction](https://docs.z.ai/api-reference/introduction) · [Flash guide](https://docs.z.ai/guides/vlm/glm-5.3-flash#how-to-use) · [Streaming Messages](https://docs.z.ai/guides/capabilities/streaming) · [Tool Streaming Output](https://docs.z.ai/guides/capabilities/stream-tool) · [Thinking Mode](https://docs.z.ai/guides/capabilities/thinking-mode#interleaved-thinking) |
| Global Coding Plan Chat Completions, `glm-5.3-flash` | OpenClaw is a supported client and its documentation covers the Flash model, streaming tools and an opt-in display policy. ZCode documents Flash through its Coding Plan Anthropic Messages preset. The provider publishes no display-safe field for Tori’s exact Chat Completions path with tools before or after a tool result. Coding Plan use is limited to supported clients, and the provider pages reviewed establish no Tori entitlement. [Usage policy](https://docs.z.ai/devpack/usage-policy) · [OpenClaw on Coding Plan](https://docs.z.ai/devpack/tool/openclaw) · [OpenClaw transport](https://docs.openclaw.ai/providers/zai#endpoints) · [OpenClaw display policy](https://docs.openclaw.ai/tools/thinking#reasoning-visibility-reasoning) · [ZCode model setup](https://zcode.z.ai/en/docs/configuration) |
| Z.AI Responses as documented for Codex | The official Codex configuration declares reasoning-summary support for **GLM-5.4** on the separate Responses endpoint. Its default summary value is none. The published configuration is scoped to Codex. It supplies neither a standard API Flash tool-summary contract nor Tori’s entitlement to use that route. [Z.AI Codex setup](https://docs.z.ai/devpack/tool/codex#1-create-the-model-catalog-file) |
| Installed VICT–Mastra adapter and Settings | Exact standard Flash has qualified native tools and no mounted Thinking display. Exact Coding Plan Flash with its mounted source describes Thinking as tool-free. With an eligible effect tool or an SDK skill function present, native transport continues and the app has no public display source. Forcing that source with SDK functions fails before transport. [Pinned wrapper and qualification](https://github.com/radz2291/vict-02/blob/3dfe3475319c42aa29c2d629a242f7608f2c63f5/packages/mastra/compat/tori-coding-plan/README.md) · [Mounted adapter descriptor](https://github.com/radz2291/vict-02/blob/27bba9efb3ed0a8d9f63b414e9904c40a029d94a/packages/mastra/compat/tori-chatgpt-plan/src/router-capability-evidence.ts) |

The smallest engineering prerequisite for additional display is an official
user-display contract for an eligible exact model and route that separates
the public stream from private continuation, including after a real tool
result. Qualification can then use one opt-in upstream VICT–Mastra source
and repeat the existing same-turn, persistence, cancellation and no-replay
checks before changing Settings. Buffering the same continuation text until
the turn settles supplies no missing display contract. A legitimate release
decision is to accept the current provider-qualified behavior and track GLM
tool-bearing display separately. If GLM tool-bearing Thinking is made a
mandatory acceptance item, that item stays held for the exact contract and an
authorized route. The published focused live Builder criterion accepts an
approved provider and was met through ChatGPT Plan.

### Reproduced Windows boundary

The runtime source is `e2dda29ce7f272e5ec67930562f6bc399f86aa67`. The
review base `6392817a118e091bc6b770be3507ed0ed0ef918a` adds documentation
only. The proof extends the intercepted tool transport fixture. It alters
no app, provider, authorization, package or build asset code.

- VICT Foundry `4bfac02691539cb9f02aef3b7753a1030e99b2cf`
  at `.agents/skills/vict-app-foundry/SKILL.md`. The matching Tori skill is
  `.agents/skills/tori-extension-builder/SKILL.md` at the reviewed base.
- VICT–Mastra source `27bba9efb3ed0a8d9f63b414e9904c40a029d94a`.
  Installed archive SHA-256 `dbff4cf35415541621efc0d502e20c79188b54cf6f8f97cc31c984fd90be4ac4`.
  Verified 19-package set `sha256:f2070acaaf22d7312cc36bc3958f3787276c1d52a8916877156b843dfffc9f34`.
- Native Windows Node 24.22.3, existing 22 asset files from the exact review
  build at manifest `sha256:00d982d431d6e1390f8a2ba70e7e8bd396cd0ad736519976e0a79fddd5741b26`.
  Worker manifest `47b1af1cd4a5c5b5d04103c7559229a23212f08dfe3d9c27fcbcf3a30c276f95` with matching supervisor source.
- Using the installed native Mastra transport, one unused effect tool and
  one subsequently called tool both received the same first two normalized
  fragments and initial answer text. The used tool ran once. Its continuation
  carried the two original fragments in order with the exact assistant call
  and tool result, then received two more fictional fragments after the tool
  result. Public display bound to a request advertising any SDK function
  failed before the intercepted request and emitted zero events. The
  tool-free control published two deltas via the approved sideband and no
  raw parts or reasoning in the ordinary SDK stream.
- The disposable Windows app got byte-identical intercepted responses
  across six sends. In pairs, effect tools and skills advertised 4 SDK
  functions, skills alone advertised 2, and tools and skills unassigned
  advertised 0. The corresponding visible event counts were `0, 0, 0, 0, 2, 2`
  deltas. Tool-free Thinking remained on its exact reply after reopen.
  Every follow-up retained public reply history without earlier Thinking
  in the outbound model context. This is HTTP, SSE and browser-parser fixture
  evidence.
- The ChatGPT summary comparison retained four ordered summaries from eight
  chunks on each of two controlled replies in its text-only setup. The
  same reply reopened and the subsequent request excluded prior diagnostics.
  The six capability and ordered retention tests passed, including the exact
  tool-free capability label, unknown identity and custom endpoint refusal
  to inherit capability evidence, and parity of the 317 provider choices.
  The latest live Builder walkthrough remains separate. That turn had no
  approved summary in its public trace.

```powershell
& $node scripts/verify-stage02-package-pins.mjs vendor/stage02/manifest.json package-lock.json
& $node --disable-warning=ExperimentalWarning test/host/coding-plan-thinking-wire.proof.mjs
& $node --disable-warning=ExperimentalWarning test/host/stage04-thinking-parity.proof.mts coding-plan $assets $worker
& $node --disable-warning=ExperimentalWarning test/host/stage04-thinking-parity.proof.mts chatgpt $assets
& $node --disable-warning=ExperimentalWarning --test test/host/provider-capabilities.test.mts test/host/ordered-thinking-retention.test.ts
$env:TORI_STAGE04_WINDOWS_WORKER = $worker
& $node --disable-warning=ExperimentalWarning scripts/verify-stage04-windows-healer.mts
```

Provider network requests in these fixtures were intercepted, with fictional
inputs and synthetic credentials only. This follow-up produced no new live
provider result or live browser action. The adapter's pre-existing public
Thinking boundary remains in force.

## Review prerequisites and order

| Gate | Current evidence and remaining action |
| --- | --- |
| TORIS4-006 Builder and preview, TORIS4-007 Operator | Both in review. The live candidate and controlled exact approval/write/rollback evidence are available. Their owners still need to resolve review. The native chat admission and stock form prerequisite tickets TORIS4-011 and TORIS4-012 are done. [Builder](builder-preview.md) · [Operator](operator-selection.md) · [Controlled cumulative lifecycle](guarded-cumulative-follow-up.md) |
| TORIS4-008 Healer | The controlled native Windows rerun passed 1/1 on the exact corrected runtime. The generated Film Practice Log diagnosed unavailable pinned guest run `run_a2229c7f-a11c-44a0-995a-b5aba36d2172` at occurrence 3. Failed repair preserved serving selection and records. Exact ChangeSet `be55898d-919b-4273-a0fe-6fde4fa1cd8d` selected the compatible target at occurrence 4 after explicit fixture approval. A further write and cold reopen retained both records and the original chat. Its Work dependencies are TORIS4-006 and TORIS4-007. [Earlier native receipt](guarded-cumulative-follow-up.md#after-an-explicit-generated-release-selection) |
| TORIS4-009 live Builder | Exact Windows live gate passed on GPT-6.2 Sol. Both ticket criteria are checked. Work still displays todo because TORIS4-006 and TORIS4-007 remain in review. No additional live GLM request is needed to satisfy this criterion. [Native live receipts](live-chatgpt-plan-film-practice-log.md#corrected-exact-build-live-pass) |
| TORIS4-010 and TORIS4-001 Stage 4 closure | Independent Windows lifecycle and archive/recovery evidence exist for prior compiled candidates, and the pinned reviewer passed the provider capability work, mounted SDK inspection fallback and optional-null delta within their stated scopes. There is no single signed-off reconciliation of all six instruments, controlled lifecycle/recovery and earlier-stage regressions against the final integrated candidate. Provide an independent exact-build closeout with linked receipts after TORIS4-008 and TORIS4-009 are reviewed. Owner acceptance remains separate. [Independent cumulative review](cumulative-independent-review.md) · [Guarded archive/recovery review](guarded-cumulative-independent-review.md) · [Mounted SDK inspection](chatgpt-plan-builder.md#single-model-account-and-final-inspection-checks) · [Required review scope](../../architecture/FOUNDRY-STAGE-GATE.md#3-review-gate-before-closure) |

Review upstream first. VICT [PR #7](https://github.com/radz2291/vict-02/pull/7)
at `1dc0153b383a3c59b0816cebfbd88c9abe04a660` is the ancestor of
[guarded Windows storage `810b647b`](https://github.com/radz2291/vict-02/commit/810b647b90fcc47b5077184b1d1b88a90964e4a5).
Review that storage pin before the two sibling drafts based on it.
[PR #8](https://github.com/radz2291/vict-02/pull/8) at `3dfe3475`
recovers and verifies the existing wrapper source. [PR #9](https://github.com/radz2291/vict-02/pull/9)
at `27bba9ef` supplies the exact capability and ChatGPT transport pin. Their
changed paths are disjoint. Wrapper provenance can be reviewed first on
that common base. It is already byte-equivalent to the installed wrapper
and is outside the runtime’s ancestry.

Review the Tori stack bottom up from
[integration `3c4c18d1`](https://github.com/radz2291/VICT-TORI-Agent/commit/3c4c18d1b33e55cabde221a4cbde691ba7de43d8),
which descends from current `main` `774cb6d`. The draft base chain is
[PR #7](https://github.com/radz2291/VICT-TORI-Agent/pull/7) → [#8](https://github.com/radz2291/VICT-TORI-Agent/pull/8)
→ [#9](https://github.com/radz2291/VICT-TORI-Agent/pull/9) → [#10](https://github.com/radz2291/VICT-TORI-Agent/pull/10)
→ [#11](https://github.com/radz2291/VICT-TORI-Agent/pull/11) → [#12](https://github.com/radz2291/VICT-TORI-Agent/pull/12)
→ [#13](https://github.com/radz2291/VICT-TORI-Agent/pull/13).
Review the cumulative tip as one release candidate after resolving upstream
pins and Stage 4 closeout. Intermediate preview launchers are cumulative
review inputs with their own recorded scopes. Integration and release
authorization remain with the owner.
