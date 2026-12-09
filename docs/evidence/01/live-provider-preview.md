# Stage 01 live provider preview

Stage remains open. Tested Tori source e24d7ac3c4320e22c5d743335994fbd9df784a07 with VICT Mastra archive SHA-256 86141e23fb5f5306b04d74d4d2dedd02d58156ea1dc6a0c875a6221c0adf5538. The ordinary local preview launcher registered the actual VICT Mastra adapters and did not load a fixture.

- The owner-configured Z.AI Coding Plan connection returned a real GLM 5.3 Flash response in the Reviewer workspace. The browser showed native VICT admission and completion. The receipt recorded provider zai-coding-plan, model glm-5.3-flash, completed.
- The independently configured ChatGPT plan connection was present in the same preview. Enabled it, selected gpt-6.2-sol and sent a separate synthetic test in the Reviewer workspace. The receipt recorded provider openai-chatgpt-plan, model gpt-6.2-sol, failed with the public code VICT_AGENT_TURN_FAILED. A subsequent Settings model-access check passed. This proves model access but not live generation for this candidate. The generic diagnostic did not distinguish provider refusal, response identity, prompt shape or stream completion.
- Restored GLM as the default. Did not modify/send the owner draft or change the older signed-in workspace. No credential values, provider payloads or private conversation data were extracted or retained in this evidence.
- Next isolate ChatGPT on a clean synthetic turn with its existing authorized connection, then add only allowlisted, content-free diagnostics if it still fails. Do not weaken identity checks, expose provider error bodies, use a parallel route, or ask for another login just because generation failed. Concurrent two-provider runs and selective Stop, live approved reasoning summaries, restart/partial-answer recovery, and independent final qualification remain open.

Exact installed Windows candidate rerun: Node 24.22.3 test/**/*.test.ts, 81 passed, zero failed or skipped.

## Fresh workspace and real restart

In a separate, initially empty Windows workspace on the same installed app and archive, the owner authorized ChatGPT plan from Settings. The launcher used the existing Windows-protected vault key and attached only the installed adapter's content-free diagnostic. No fixture, alternate provider path, owner chat, or prior grant was used.

- GPT-6.2 Sol completed a first browser turn and returned the expected answer. The adapter confirmed model identity and successful completion. Earlier failure after GLM history is not reproduced in this fresh route; the cause of that failure remains unproven.
- Stopped the host process and launched a new one against the same test workspace. The next browser session immediately showed the previous reply. Without reauthorization or reselecting a model, a new live turn used the previous answer and returned the expected result. This proves workspace and grant persistence across a process restart within the grant's validity, not refresh after expiry.
- A separate browser turn in Reviewer workspace showed Response stopped. The same installed adapter reported cancelled; completed history in Tori workspace remained intact. This was not a concurrent two-provider test.
- Live provider reasoning was not configured for these ordinary text turns. Zero summary events cannot be interpreted as a provider denial. One-turn model switching, live two-provider overlap/selective Stop, reasoning, provider-cutoff recovery and final independent qualification remain open.

## Two-provider switch repaired

Both live providers ran in the same isolated Windows workspace. The previously authorized development-only GLM credential was added through Tori's existing Settings service and encrypted vault; ChatGPT used the existing consented connection. The browser changed the saved default; this was not evidence of a per-turn picker.

- Original adapter: ChatGPT answered 43 and 51. After switching to GLM, it used the transcript to answer 94. Switching back to ChatGPT failed before its route reached the request.
- After VICT Foundation commit 72e29ac, the text-only adapter replays portable public text, excludes assistant reasoning and provider-specific options, and continues to refuse unsupported tools and non-text input. It does not rewrite stored history. TypeScript built and both adapter regression tests passed; the outbound-body test covers private-reasoning and provider-option canaries.
- The rebuilt Mastra archive SHA-256 is d1d7bbab6ed0f2501e5307d90c2ca5ce63e9c4a782c5898d31fcf7124b5bb780. The three affected dist files were copied from this archive into the existing isolated installed graph for the live check, not a clean reinstall. After restarting that host, ChatGPT used the same GLM history and returned 84. Governed receipts confirmed the exact two routes and failed-before/succeeded-after outcome.
- With two separate browser chats, ChatGPT and GLM were both active. ChatGPT Stop was confirmed by its cancelled receipt while GLM remained running and its chat did not show the other chat's test marker. This alone is not a completed isolation test.

The long GLM run did not finish during observation and was explicitly stopped; a subsequent short GLM turn completed. The installed candidate passed all 81 TypeScript Node regression tests again. Keep the completion part of the concurrent isolation gate open, along with the live summary and final qualification gates.

## Follow-up: live overlapping sessions and exact Stop

On the repaired installed preview, two separately authenticated local clients exercised the ordinary native Conversation send and Stop endpoints. Each selected a different declared session. The test used two independently authorized real models and opposite randomly generated synthetic markers.

- Both runs were observed active before Stop: GLM at 3488.7 ms, ChatGPT at 3555.6 ms, then GLM still active at 3557.3 ms on one runner's monotonic clock. An attempted Stop of the GLM run from the ChatGPT session was rejected (HTTP 409). The correct-session Stop succeeded at 3583.2 ms. Both terminal states were observed by 12729.2 ms.
- VICT recorded GLM 5.3 Flash as cancelled and GPT-6.2 Sol as completed. The surviving assistant reply carried its own marker; neither projected chat contained the other's marker. This native HTTP overlap evidence complements the earlier browser send and Stop runs. It does not verify all tool/receipt scope cases or restart after this specific overlap.
- A9 readiness: the current owner-configured launch path does not wire the explicit summary source. The live ChatGPT diagnostic accordingly reported not-configured. This is not provider denial; neither exact-route live emission nor browser summary-and-Stop has been established. Do not enable generic reasoning.

## Live provider-approved summary reproduced

The owner renewed the rejected ChatGPT-plan authorization through the isolated preview's Settings. An opt-in local diagnostic wired the existing VICT summary source to this exact route only: GPT-6.2 Sol via OpenAI Responses. Ordinary public text and summary events stayed separate. Raw payloads, keys and summary text were not retained in this evidence.

- Before the fix the live provider returned twelve allowlisted event types in one completed run, but no deltas matched. Count-only inspection of a second run found the delta had the expected native ID, indices, sequence and delta, plus one string-valued opaque transport padding field (obfuscation).
- VICT Foundation commit 5edaac5 accepts that optional field on the known summary delta only and discards it. It still refuses unknown shapes and requires the matching typed Mastra delta for that exact provider event. The TypeScript build and both targeted adapter tests passed, including a non-leak canary. Archive SHA-256: 82f7187eeb8233b4f71ffc805b40576a940f8583e36ea244f6d9aa1f115e40fc. The isolated preview used the three changed dist files, not a fresh installation.
- Live observations after the fix varied by turn: zero, one, and two matched deltas across completed calls. The actual browser displayed the Approved reasoning summary disclosure before completion. One browser text-length sample was recorded with no summary content. This proves one active browser rendering, not two separately observed increments. The attempted Stop did not settle before the run completed; Stop while an approved summary is active remains unverified. The diagnostic owner-host wiring is local-only and not production enabled.

A separate live run subsequently passed Stop while the Approved reasoning summary region was visible. The browser showed Response stopped, removed the transient region, and VICT recorded the exact stopped ChatGPT turn as cancelled. Two distinct browser-rendered updates on one run and the final clean-candidate qualification still remain to be verified.

### Follow-up: keep the summary path Mastra-owned

The approved architecture: Mastra owns the provider request and stream decoder; VICT–Mastra only gates and publishes approved, run-scoped summary events; Tori renders the existing VICT disclosure and routes Stop. Do not add a separate provider parser, summary generator, or alternate transport in Tori.

The installed JS, declaration, and source map for the patched adapter matched the recorded archive byte-for-byte. A follow-up browser run showed the active summary area, but sampling did not verify two distinct rendered text updates. This does not close the gate. The current send request preserves exact session and settings-revision bindings but exposes no owner-mode per-turn route override; the previous live switch used the workspace default. Reuse the existing VICT admission/variant seam for the one-message choice rather than rewriting defaults or bypassing VICT.

## Parallel integration checkpoint

Tori ad40fa6 wires the existing VICT–Mastra summary source into the normal local Settings qualification launcher with explicit `--provider-approved-summary` opt-in. No alternate provider parser or chat transport was added; environment configuration is unchanged when the flag is absent. Tori e74ad0e passed the focused owner Settings test with two synthetic approved fragments on the scoped transient subscription, no replay after terminal, and no fragments in history. This is fixture proof, not two incremental live browser renders.

Tori 1baa928 adds a model choice for one native Conversation turn. Six focused tests passed on matching local archives, including a stale choice returning 409 without sending, duplicate request not dispatching twice, and the next unmodified turn using the saved default. In the in-app browser, the isolated synthetic preview's model-b response was followed by a model-a response with no new selection. Both completed. Final combined live provider and summary proof are still required.

A separate clean Windows staging tree verified all 14 local archive hashes and unchanged dependency metadata. Exact Node 24.22.3 / npm 11.19.1 install and independent Linux x64 qualification were launched; this is not a result or a final pack closure.

Combined live browser proof on the opt-in owner Settings launcher and one-message picker: GLM was saved as the default in the isolated workspace. GPT-6.2 Sol was chosen for one message only; its native VICT receipt completed and the real browser showed the provider-approved summary. The next unmodified message completed via GLM 5.3 Flash, as confirmed by its native VICT receipt. The ChatGPT turn produced one matched native summary delta, so this still does not establish two distinct browser updates. The browser build used the matched isolated archive installation; recovery changes and the exact final clean candidate are not included in this proof.

Clean interim archive reproducibility passed with Node 24.22.3 and npm 11.19.1: Windows x64 clean install, Vite build, 91/91 tests; Ubuntu 24.04 x64 clean install, native dependency checks, Vite build, 90 passed plus the expected Windows-specific key test skipped, no failures. These runs used the summary-padding archive. The combined recovery candidate is pinned separately at app commit 8f69907, VICT–Mastra source 53706ed, archive SHA-256 c7839c12d51c36867c0f6724c622514efd3dd0a19fdffbbd55127c7fd3505827; the 14 package hashes and unchanged dependency metadata verified. Final clean qualification has been started on both platforms and must not be inferred from interim results.
