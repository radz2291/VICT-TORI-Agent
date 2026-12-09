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
