# Coding Plan Thinking when tools are available

**Existing live display boundary confirmed on 14 December 2026 MYT.** The current route-qualified VICT–Mastra sideband safely streams Coding Plan `glm-5.3-flash` Thinking when the admitted model request has no SDK tools. For a turn that can call a tool, the first safe opportunity to expose Thinking under a zero-call requirement is after the complete governed turn confirms zero calls. Showing it incrementally would expose content from a turn that might later call a tool. The current app keeps the existing route guard and native Mastra tool path.

## Provider and source authority

Z.AI documents interleaved Thinking before and between tool calls. A continuation with tool results preserves the provider's complete reasoning content in its original order. Coding Plan enables preserved Thinking by default for this model generation. The Chat Completion contract documents `tool_choice: auto` for choosing among advertised tools. [Z.AI Thinking mode](https://docs.z.ai/guides/capabilities/thinking-mode#interleaved-thinking) · [Chat Completion API](https://docs.z.ai/api-reference/llm/chat-completion)

This investigation used Tori `b26ac4ddec693528572c5de767106cd666631de9`, the 19-archive package set `sha256:225e26f11d632741ac6f368faa29661f8c46acfb0a560192aa72cb1f7213e895`, Mastra Core `1.88.0-alpha.10` and VICT–Mastra `0.4.0-rc.1`. The governed skill overlay is pinned to `1dc0153b383a3c59b0816cebfbd88c9abe04a660`. The separate Coding Plan wrapper comes from the accepted Stage 1 archive. The governed skill source tree at that pin lacks the wrapper's TypeScript, and its distributed source map omits embedded source. Any upstream change to this wrapper needs the original source and a reproducible compatibility overlay. [Governed skill overlay receipt](../../../vendor/stage04/governed-skills-receipt.json) · [Stage 1 archive manifest](../../../vendor/stage01/manifest.json) · [Earlier native Thinking evidence](../01/owner-review-thinking.md)

The installed provider factory pins the exact endpoint, provider, model and SDK protocol. Its tool-free display branch diverts normalized reasoning into the qualified sideband and removes those parts and raw provider metadata from Mastra's ordinary input. With tools available and no display source, it keeps the native SDK path, including same-turn reasoning continuation. Opening the current display source with SDK tools is explicitly rejected before transport. The current Tori app also excludes a skill-enabled request from that chat-only sideband because native skill discovery and loading are SDK tools. [Exact Windows app pairing](cumulative-thinking.md)

## App cases distinguished in the Windows proof

| Effective assignments for the same ordinary prompt | Admitted effect tools | Tools advertised to the provider | Tool calls | Displayed deltas |
| --- | ---: | ---: | ---: | ---: |
| Builder and Scene Review tools eligible, with Builder skill | 2 | 4 | 0 | 0 |
| Builder skill only | 0 | 2 | 0 | 0 |
| Tools and skill both unassigned | 0 | 0 | 0 | 2 |

The tool-free display persisted on the owning reply through reopen and stayed out of the next-turn request. The current UI has no qualified stream for either of the first two rows. The separate ChatGPT summary path retained four summaries in one ordered reply disclosure. [Controlled app pairing and persistence](cumulative-thinking.md)

## Controlled installed wire probe

Run with Node 24.22.3 against the installed archives from the consumer lock. The probe intercepts every provider call, checks its fictional authorization value and returns fictional streamed responses. A pure fixture tool returns a fixed count. It exercises the installed VICT model factory and native Mastra wire behavior. The existing browser lifecycle separately covers VICT tool admission, approvals and effect receipts. [Independent Windows lifecycle](cumulative-independent-review.md)

```powershell
node scripts/verify-stage02-package-pins.mjs vendor/stage02/manifest.json package-lock.json
node --disable-warning=ExperimentalWarning test/host/coding-plan-thinking-wire.proof.mjs
```

| Case | Observed result |
| --- | --- |
| One eligible unused tool | Initial request carried one tool. Two normalized Thinking deltas and the first answer text arrived before successful completion. The fixture tool remained unused. |
| One eligible tool subsequently called | The same Thinking and first text prefix arrived, followed by a real normalized tool call. The next native request in that same conversation turn contained the exact two original fragments as `reasoning_content` beside the assistant tool call and its tool reply. The pure fixture tool ran once. |
| Existing display source plus SDK tool | The pinned wrapper returned `VICT_MASTRA_NATIVE_REASONING_REQUIRES_CHAT_ONLY`. The intercepted provider request count and public Thinking event count did not change. |
| Existing display source, zero SDK tools | The existing sideband emitted both approved deltas. Mastra's ordinary model stream received neither the reasoning parts nor raw parts. |

The probe exited 0. The controlled tool call after an identical Thinking and text prefix demonstrates that seeing initial answer text also cannot establish that a candidate turn will stay tool-free. The next request with private reasoning was a continuation of the same turn to the same pinned provider. Current Tori separately supplies public user and assistant text as shared context on a later turn. The previous tool-free GLM and ChatGPT app proofs checked that retained Thinking stayed out of that later request. [Provider-wire proof](../../../test/host/coding-plan-thinking-wire.proof.mjs) · [App persistence and exclusion evidence](cumulative-thinking.md)

## Identical provider bytes on the installed cumulative app

The enhanced native HTTP and SSE fixture ran on Windows Node 24.22.3 against `a01a2f157729d32e5d5089f045cff84ffa35fe4d`, unchanged serving Thinking sources and the same 19 archives. It sent the same initial fictional prompt to the same Coding Plan `glm-5.3-flash` route under each Settings assignment, with the same selected release. Each of the six intercepted requests received identical SSE bytes at SHA-256 `96ca8f1c9f16cde84d86e6926dc5a5ea83ddfeb89c0e57161440d220f3af3bcd`. Every request completed with the public fictional reply and made zero tool requests.

| Settings assignment | VICT effect tools admitted | Exact SDK function names on transport | Parsed public Thinking frames on first reply and follow-up |
| --- | ---: | --- | --- |
| Tools and Skills | 2 | `tori_builder_prepare`, `tori_scene-review_card_offer`, `search_skills`, `load_skill` | None |
| Skills only | 0 | `search_skills`, `load_skill` | None |
| Tools and Skills unassigned | 0 | None | Start, two deltas and end |

Tori's ordinary tool count does not include Mastra's skill-discovery functions. The pinned adapter installs the governed native skill input processor when the current actor, workspace, turn, agent and revision are eligible. That processor returns native `search_skills` and `load_skill` functions to the SDK call and only adds `skill_read` after a qualified load. The pinned Coding Plan wrapper checks SDK tool count before issuing its underlying provider request. With an active display source and any advertised SDK function, it refuses the request and emits no Thinking. With advertised functions and no display source, it passes the native stream through. With no advertised functions, it normalizes approved Thinking into the private display channel and strips raw and reasoning parts from Mastra's ordinary stream. The installed app omits the GLM display source for both effective tool-bearing cases and keeps normal model routing available. [Host routing and scope](../../../src/host/native-fixture.ts) · [Pinned overlay receipt](../../../vendor/stage04/governed-skills-receipt.json)

Each follow-up retained the previous public assistant reply in its outbound context. None replayed a prior Thinking fragment. The tool-free comparison closed and reopened the fixture between the initial reply and the follow-up, then read back the exact original diagnostic on its owning reply. Tools and Skills changed through the normal Settings port. The fixture checked the same-origin browser event parser and ordered disclosure data. Browser rendering and live provider behavior were outside this controlled check. The separate wire probe independently exercised a subsequent native tool call, preserving its actual same-turn reasoning and refusing a display-enabled request before any provider traffic. All three processes exited 0, including the existing ChatGPT summary fixture with eight deltas per turn and four parts in one retained disclosure.

```powershell
& $toriNode --disable-warning=ExperimentalWarning test/host/stage04-thinking-parity.proof.mts coding-plan var/browser-build $toriWorker
& $toriNode --disable-warning=ExperimentalWarning test/host/stage04-thinking-parity.proof.mts chatgpt var/browser-build
& $toriNode --disable-warning=ExperimentalWarning test/host/coding-plan-thinking-wire.proof.mjs
```

## Qualification boundary

A future settled-only display path could preserve native tool transport and keep a private, turn-scoped capture of display-qualified fragments until authoritative success. It would need to discard the capture for tool attempts, including denied or malformed tool calls and native skill calls, as well as Stop, failure and revoked scope. The published result would attach to the exact approved reply after completion. That path needs a separate display contract and retention qualification, including cancellation, restart, full content and next-turn isolation. It cannot deliver incremental Thinking when tool use remains possible. Upstream source, installed pins, app behavior and provider settings remain on the reviewed revision.

The controlled Coding Plan app, ChatGPT app and native wire commands above also all exited 0 on the new Windows storage pin `7f224f06bd63f8681ea2c8e946180de35f70c7a4c9693aa62e5a2fe7309b38ea`. The archive changes are confined to the guarded LibSQL setup. Skills-only still exposed two SDK functions and no display frames on the same intercepted provider bytes. No earlier Thinking marker appeared in a subsequent turn.
