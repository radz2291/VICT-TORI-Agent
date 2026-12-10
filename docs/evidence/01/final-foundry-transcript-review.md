# Stage 01 final Foundry transcript review

Base: Tori `9dc6e3eedacdc8ca4d6ccd7a35099e7d3b242cb3` (merged PR #4). Exact candidate: the tree carrying this record and the renderer archive in [the manifest](../../../vendor/stage01/manifest.json).

**Finding on the base.** A clean GitHub install compiled and sent messages, but the browser could not open Edit, even after reload. The authenticated selected-release inspection and settled message-version projection both passed. The packed stock VICT Conversation passed through the editor but did not render the actions snippet. This is a product failure, not missing Mastra history or missing declaration authority.

**Correction.** Restore the stock renderer's one user-message action outlet from the earlier [inline transcript review patch](inline-stock-transcript-review.patch). The exact [archive delta](stock-transcript-message-actions-repair.patch) changes only `src/Conversation.svelte` in the VICT UI AI Svelte archive. The archive retains the already qualified ordered trace and scroll behavior. The lock and manifest pin its new SHA-512. No Tori-owned transcript, action bypass, new route, provider change, or data migration. Other 18 archives are byte-identical. This is the Tori distribution repair; it does not publish an npm package or update the separate VICT main branch.

## Clean-consumer gate

- `npm ci`, `npm ls --all`, and `npm run build` passed on Linux/Node 24.22.3. All 19 archive checksums agree with both the manifest and lock. The previously existing Vite bundle size warning is not a failing check.
- The [browser proof](../../../scripts/verify-stage01-message-versions.py) boots the compiled app with generated data and no credentials. It starts at the user-visible composer, verifies Edit/Cancel/Save, then keyboard Previous/Next at 390 px and repeats on a cold host restart. The exact original and revised messages are visible in the same conversation. It compares the authenticated Inspector's selection, source stamp, and declared edit/navigation/chat/delete actions with the installed release; unauthenticated inspection is refused.
- The full regression suite: 116 passed, one Windows-only check skipped on Linux. The seven guarded Foundry authority and recovery checks also passed, including confirmation/replay refusal, release binding, cold deletion settlement, and unrelated-chat preservation. `npm run verify:stage01-lifecycle` verified ordered diagnostic persistence, cancel, nested versions, deletion, and no diagnostic text in the next model input.
- The existing [live GLM and ChatGPT evidence](owner-review-ordered-trace.md) remains prior evidence, not a new live-provider claim. This pass used the installed source-backed Inspector; it did not assess the separate held Designer App Map redesign or claim a rendered App Map. No credentials or owner data were used.

Run the proof with `python scripts/verify-stage01-message-versions.py` after building, with Python Playwright and Chromium installed (or pass `--chromium` with an installed executable). Use generated-only workspaces. For the authority rerun:

```sh
node --disable-warning=ExperimentalWarning --test test/host/disposable-branch-tree-launcher.proof.mts test/host/branch-owner-command-native-binding.proof.mts test/host/dedicated-branch-tree-cold-review.proof.mts test/host/conversation-delete-installed-qualification.proof.mts
npm run verify:stage01-lifecycle
```
