# Project state

**7 December 2026 (MYT) · Stage 00 accepted · Stage 01 authorized**

The owner accepted the architecture subject to five amendments and added native reasoning streaming as a sixth requirement. All six are represented in the [master specification](docs/architecture/MASTER-SPEC.md) and traced to acceptance in the [Stage 00 closure record](docs/stages/00-architecture.md). The official repository is [radz2291/VICT-TORI-Agent](https://github.com/radz2291/VICT-TORI-Agent). The accepted architecture and baseline evidence are recorded in [PR #1](https://github.com/radz2291/VICT-TORI-Agent/pull/1).

## Verified baseline

- The [complete accepted investigation](docs/architecture/MASTRA-VICT-INVESTIGATION.md) is preserved. Its seven installed synthetic probes passed again against eight matching VICT package archives.
- The [composite baseline reproduction](docs/evidence/00/README.md) confirmed that the pinned VICT YAML lane refuses a second agent profile, workflow or schedule. Source review also confirmed the native scheduled assembly's singleton workflow and schedule bindings.
- The [reasoning baseline](docs/evidence/00/README.md#reasoning-stream-baseline) confirmed incrementally emitted reasoning events in pinned Mastra using a synthetic fixture, their exclusion from VICT v1, and the existing Reasoning UI. Live display eligibility depends on the exact provider route.
- Framework baseline is [VICT CF03 at 4bfac02691539cb9f02aef3b7753a1030e99b2cf](https://github.com/radz2291/vict-02/commit/4bfac02691539cb9f02aef3b7753a1030e99b2cf). Exact pack integrity and reproduction commands live in the [evidence record](docs/evidence/00/README.md).

## Current Stage 01 disposition (10 December 2026 MYT)

The original Stage 01 core qualified. The later Stage 01 revisions now have a combined private review candidate. **Owner review reopened Stage 01 for GLM Thinking. The inline editor follow-up is verified; live GLM Thinking in Tori is not. Do not switch the existing workspace or advance to Stage 02.**

- **Already qualified on the original live core:** owner-configured providers, real ChatGPT and GLM, model switching and history after restart, overlapping isolated runs and selective Stop, and provider-approved Thinking. In the revised browser, Thinking stays with its completed reply in the current tab. It is not stored for reload.
- **Message versions and chat lifecycle:** the combined guarded candidate passed live GLM edits and exact Previous/Next restoration in one chat; it passed named Cancel, persisted Pending and completion after a real process restart on generated archived chats. The unrelated chat was unchanged. The independent Foundry review traced the declared revision actions to their installed VICT authority and verified forced-restart recovery.
- **Fresh workspace:** executable `574de34` has no preloaded model or simulated replies. Real Settings configuration, one real GLM reply, and connection/model/history after a cold restart were verified on MyTingkap without touching the existing workspace.
- **Delivery evidence:** Independent Foundry checks passed on the combined implementation. The final owner-review ZIP passed a clean Linux install, seven regression tests, a separate fresh-workspace test and browser build. The separate App Map redesign is not part of this delivery.

See the [combined evidence](docs/evidence/01/combined-live-review.md) and the [owner-review follow-up](docs/evidence/01/owner-review-thinking.md). No historical migration, push, merge, publication, deployment or Stage 02 work.

## Earlier Stage 01 core qualification (historical)

Exact Tori candidate 760dee1 on MyTingkap passed clean Windows and Linux x64 installation and full regression (98 Windows passes; 97 Linux passes plus one Windows-only skip). See the [current checklist](docs/evidence/01/stage01-checklist.md).

The actual app passed live ChatGPT/GLM switching with history recovered after restart, simultaneous isolated conversations with selective Stop, and a live approved summary that updated twice and could be stopped while visible. Independent packed checks confirmed reasoning privacy and v1 compatibility with tracing off. Native Mastra remains responsible for routing and decoding; Tori does not duplicate it.

The browser and independent rerun also verified Settings-selected mode and tool permissions with an isolated, no-network release. That proof does not grant any tools to live providers. The final candidate 63e4f35 passed a clean Windows build and 99/99 tests, and the independent exact-source retest passed 3/3. The [Stage 01 closure record](docs/stages/01-closure.md) documents the verified scope. No further owner sign-in is needed. Submit this exact candidate for owner review before merging or proceeding to Stage 02.
### Earlier qualification checkpoints (historical, superseded above)

The MyTingkap offline build now mounts the declared stock VICT Conversation in the ordinary browser workspace. In-app browser Send, exact Stop and changing the next-turn model in stock Environment passed using synthetic providers. A package-backed regression reopened the same conversation and model history after host restart. The authenticated inspection view matched the selected release; it does not certify actual browser or provider execution. The held App Map redesign is unchanged.

The browser live qualification produced replies from two models in one conversation under a single ChatGPT-plan connection, and a separate turn stopped; no approved provider summary was observed. Environment now offers OpenAI API key alongside ChatGPT-plan sign-in. The browser verified the key/model form, and the installed native Mastra path completed a test with a stubbed OpenAI transport. A real API-key reply and a live sign-in from Environment remain unverified. The exact clean Windows and canonical Linux x64 candidate installed, built without loader overrides, and the canonical Linux candidate passed all 84 offline tests. Stage 01 stays open for ordinary live setup, a second approved connection, remaining live and limits tests, and review.

The owner resumed Stage 01 after the evidence audit. Keep the new clean consumer/package, native Conversation and Environment, exact live model switching and overlap, live approved summaries and Stop, privacy and independent review as distinct proofs. Resolve the product limits audit under D11. Use the open UI proposal PR #2 as design input, not a merged or separately approved release. See the [current evidence](docs/evidence/01/implementation-checkpoint.md) and [execution variant note](docs/architecture/STAGE-01-EXECUTION-VARIANTS.md). Do not advance to Stage 02 while these items remain open. Nothing has been pushed or deployed from this working slice.

## Open work and authority

- **Current authority:** the owner authorized delivery from Stage 00 through Stage 06. Begin Stage 01 after the Stage 00 merge. Record and verify each stage before moving on; do not carry a failed or unproven gate forward.
- **Open upstream work:** VICT turn and provider admission (A1/A2), the first two-profile composition slice (A7) and the provider-approved reasoning projection (A9). The full workflow and schedule composition proof belongs to Stage 02.
- **Stage 01 gate:** follow the [Stage 01 handoff](docs/stages/01-minimal-core.md). The live two-model switch, overlapping isolated executions, and live browser reasoning and cancellation remain product proof requirements. Owner settings must also support provider removal and editing the initial agent’s instructions.
