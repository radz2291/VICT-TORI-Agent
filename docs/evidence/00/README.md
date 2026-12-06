# Stage 00 evidence

This record covers the framework baseline and the closure candidate. The accepted [Mastra–VICT investigation](../../architecture/MASTRA-VICT-INVESTIGATION.md) is preserved byte for byte with SHA-256 `1f1d8dab0c8e816cb87b1815023ed14abe2c47de012f0172093cbd3c2140a52e`. Its comparisons with historical application code are archival. Tori uses the fresh repository and package lineage below.

## Exact upstream and package lineage

| Input | Value |
| --- | --- |
| VICT source | [radz2291/vict-02 at 4bfac02691539cb9f02aef3b7753a1030e99b2cf](https://github.com/radz2291/vict-02/tree/4bfac02691539cb9f02aef3b7753a1030e99b2cf), resolved from `codex/cf03-stage-06`. |
| Build lane | Node 24.22.3 and npm 11.19.1 on Linux. Exact local VICT packs in the retained lock. The [integrity record](probes/vict-package-integrity.json) names the eight packages, local filenames, version strings and SHA-512 of the tested archives. |
| Mastra | Core 1.64.0, memory 1.28.2, libSQL 1.22.3 and VICT adapter observability pin 1.17.5. Optional tested MCP 1.17.3 and OpenAI Voice 0.13.1. [Fixture dependencies and resolution](probes/package-lock.json) |
| Foundry | [Pinned maintained source](https://github.com/radz2291/vict-02/tree/4bfac02691539cb9f02aef3b7753a1030e99b2cf/.agents/skills/vict-app-foundry) and [instrument scope and closure](https://github.com/radz2291/vict-02/blob/4bfac02691539cb9f02aef3b7753a1030e99b2cf/docs/architecture/CF03-STAGE-05-CLOSURE.md). Its fixtures qualify specific paths. Tori will qualify them through its installed product in Stages 01–04 as applicable. |

The pack bytes were verified against all eight recorded integrities before the 7 December rerun. Build the packs from the pinned source following the [original probe instructions](probes/README.md). Copy the probe files to a disposable directory before installing them. The tarballs and installed dependencies are generated on the verifier's machine.

## Checks and results

| Check | Reproduction and observed result |
| --- | --- |
| Mastra and VICT installed fixture set | In the packed consumer, run `MASTRA_TELEMETRY_DISABLED=1 npm test`. **7 passed, 0 failed, 0 skipped** on 7 December. Route and voice requests were intercepted with synthetic inputs. The original broader regression counts and comparison notes are in [the retained results](probes/probe-results.txt). |
| Stock composer and second contributions | From the Tori root after preparing the pinned VICT workspace and building its prerequisites, run `node docs/evidence/00/composite-limit.mjs /path/to/vict-cf03`. The unmodified VICT fixture composed with one agent, workflow and schedule. Adding a separate module with one further agent, workflow or schedule produced the respective singleton diagnostic. The script operates on temporary copies. [Composer source](https://github.com/radz2291/vict-02/blob/4bfac02691539cb9f02aef3b7753a1030e99b2cf/packages/scaffolder/src/composite.ts#L414) |
| Native mount boundary | Source inspection at the same pin found a requirement for exactly one mounted workflow and one schedule, plus singular workflow-agent and activation bindings. The stock fixture consumes its first workflow. A7 therefore requires installed runtime proof after any compiler change. [Native assembly](https://github.com/radz2291/vict-02/blob/4bfac02691539cb9f02aef3b7753a1030e99b2cf/packages/application/src/native-application-assembly.ts#L150) · [Fixture host](https://github.com/radz2291/vict-02/blob/4bfac02691539cb9f02aef3b7753a1030e99b2cf/examples/cf03-shift-desk/host.ts#L74) |

The original native route tests used the same underlying model on both services. The 7 December rerun covered those same synthetic fixtures. The new Tori runtime, permitted live distinct models, isolated concurrent product sessions, multi-contribution host, both integration directions and Tori's Foundry authoring loop have their own later acceptance gates.

## Reasoning stream baseline

- **Installed Mastra.** A synthetic transport check on the same `@mastra/core@1.64.0` consumer observed `reasoning-start`, two `reasoning-delta` chunks and `reasoning-end` on `fullStream`, with separate `text-delta` answer content. To reproduce, use the installed [fixture transport](probes/stage00.test.mjs) on a disposable copy, split its synthetic `reasoning_content` into two deltas and count the direct `Agent.stream().fullStream` events. The check establishes the adapter input shape. [Mastra streaming](https://mastra.ai/docs/guides/streaming)
- **Installed VICT boundary.** The accepted packed probe asserts that the private marker and reasoning events are absent from VICT's public stream. The frozen schema rejects unknown kinds. The adapter reads Mastra's `fullStream` and the existing VICT Reasoning component consumes approved display text and running state. Reuse those seams under A9. [Frozen stream](https://github.com/radz2291/vict-02/blob/4bfac02691539cb9f02aef3b7753a1030e99b2cf/packages/contracts/src/agent-stream.ts#L543) · [Mastra adapter](https://github.com/radz2291/vict-02/blob/4bfac02691539cb9f02aef3b7753a1030e99b2cf/packages/mastra/src/adapter.ts#L1048) · [Reasoning component](https://github.com/radz2291/vict-02/blob/4bfac02691539cb9f02aef3b7753a1030e99b2cf/packages/ui-ai-svelte/src/patterns/Reasoning.svelte#L8)

| Route | Evidence and Stage 01 implication |
| --- | --- |
| **Z.AI Coding Plan with GLM-5.3 Flash** | A prior VICT live probe saw `reasoning_content` and answer deltas. Z.AI documents the reasoning field in its preserved-context workflow. That probe found no separately display-designated reasoning text for the tested route. Keep it excluded from the public projection until exact-route eligibility is established. [VICT provider probe](https://github.com/radz2291/vict-02/blob/e68763b6c42f797c9bd9c900f6086c13cf29757b/docs/studio/VICT-001-PROVIDER-CHECK.md) · [Z.AI Thinking Mode](https://docs.z.ai/guides/capabilities/thinking-mode) |
| **Ollama** | The native API documents separate thinking and answer text and shows streaming examples. The pinned Tori audit routed Ollama Cloud through OpenAI-compatible Chat Completions. Qualify display eligibility and observed emission on the exact Cloud model and that adapter path before relying on it. [Ollama thinking](https://docs.ollama.com/capabilities/thinking) · [Accepted investigation](../../architecture/MASTRA-VICT-INVESTIGATION.md) |
| **OpenAI Responses** | Eligible models can opt in to provider-generated summaries. The Responses event reference documents incremental summary text. This is a candidate route for live qualification. Confirm access, exact model and Mastra adapter support before closing Stage 01. [Summary guide](https://developers.openai.com/api/docs/guides/reasoning#reasoning-summaries) · [Streaming events](https://developers.openai.com/api/reference/resources/responses/streaming-events) |

The live result required for Tori comes from the installed [Stage 01 browser check](../../stages/01-minimal-core.md#acceptance), with provider-display eligibility and the observed native event sequence recorded separately.
