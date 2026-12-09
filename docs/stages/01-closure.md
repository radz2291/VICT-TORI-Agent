# Stage 01: Minimal core qualification

**Verified on MyTingkap and ready for owner review.** Qualification is complete; no merge, deployment or Stage 02 start.

- Product and live baseline: Tori 760dee1934c46694740ad6470514f79858fb3f52.
- Qualified executable candidate: Tori 63e4f35a063ab291f86fe4e32023316fa41354a3. Handoff adds documentation and test-only private-directory portability correction 9869bc486e24b2aab14f188f8c590638f84e70d7; no executable source changed.
- VICT-Mastra provider pin: 17312d0384ee05de97fa618b1791915b62ca2a3c. See the [exact archive manifest](../evidence/01/candidate-packs.json) and lockfile.
- Test runtime: Node 24.22.3 and npm 11.19.1. The exact installed 760dee1 baseline passed 98 Windows tests and 97 Linux x64 tests with one expected Windows-only skip.
- The only executable changes after the live baseline are the separate no-network qualification launcher and the shared host path that recognizes its explicit synthetic mode. The stock declaration, visual assets, plan launcher, provider destinations and dependencies are unchanged. All 18 compiled browser assets were independently compared byte-for-byte with the live baseline. The ordinary host path still denies fixture tools. A second reviewer confirmed these source boundaries and reran the new Settings test plus the two existing provider/sign-in tests: 3/3.

## Evidence to review

The [stage checklist](../evidence/01/stage01-checklist.md) maps evidence to the [accepted spec](01-minimal-core.md). It separates live user journeys from deterministic permission, isolation, recovery, privacy and stress checks.

- Native installed release, two profiles, App Map and receipts agree. No workflow or timer was added for the proof.
- Live GPT-6.2 Sol via ChatGPT plan and GLM 5.3 Flash via Z.AI used the same thread; history survived the host restart. On 9 December the separately scoped ChatGPT run completed (11:46:59.809–11:48:56.311 UTC) while an overlapping GLM run stopped (11:47:01.608–11:47:02.408 UTC).
- Settings started without a provider. Key add/test/rotate/disable was demonstrated with a synthetic route; ChatGPT authorization and restart were live. In the tool qualification release, selecting one of two declared read tools resulted in exactly that grant on the next native turn, no invocation of the omitted tool, and persisted Settings after reopen.
- The live ChatGPT plan used the official Responses destination through the pinned Mastra gateway, with display approval for its summary class only. Two distinct browser-visible updates were observed during the reply completed at 11:41:52 UTC; a separate visible-summary Stop produced one cancelled receipt at 11:42:21 UTC. The relevant identity is the exact provider and resolved model, not a generic claim that every endpoint offers summaries.
- The packed independent privacy check denied foreign subscriptions, replay of old summary text and late updates after Stop while preserving v1 streams and the settled answer/tool state. Live generic reasoning and enabled trace export were not tested.
- Explicit oversized-request rejection, a 9,202-unit Unicode input, a byte-exact reopened 144,031-byte answer and no duplicate redispatch cover the current capacity scope. Text-only provider disconnects retain already received output; no claim is made about resuming an unfinished tool step. See the D11 bounds in the checklist.

## Final exact clean candidate

On MyTingkap, 63e4f35 passed verification of all 14 archive hashes and package metadata, an offline clean Windows install with the pinned Node/npm pair, the browser production build and **99/99 tests**. npm reported the same peer/install-script warnings present in the baseline; the installed build and suite passed. Linux x64 full-suite evidence is for the prior 760dee1 live baseline and same dependency lock, not a claim that the final fixture commit had a second full Linux run. A supplementary clean Linux install with system Node 24.19.0 exposed a test-created directory with broad permissions; Tori correctly refused to open it. The test alone now creates private directories. The revised Settings fixture then passed on installed Linux (24.19.0) and Windows (24.22.3). No vault permission checks, product source or package pins changed.

## Review boundary

Review the exact qualified source and this record. No additional provider sign-in is needed. The review does not approve a GitHub merge, production deployment, the separate App Map redesign, or commencement of Stage 02.