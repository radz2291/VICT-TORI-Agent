# Combined Forest live-provider review

**Disposition:** PASS for the scoped local candidate: Rename, Archive, Restore, and agent-instruction Save draft. **HELD** for inline message versions and permanent Delete. This is not a production activation, a replay of the original dual-provider Stage 01 qualification, or owner sign-off.

The built browser and runtime are from the combined Forest candidate `83fee27`; the subsequent `fb0ec66` change is documentation only. The combined build passed 105 installed regression tests and the desktop/compact synthetic walkthrough. The selected installed VICT authority dispatches agent draft save and chat metadata writes. The Save control is declared; sidebar UI uses stock VICT components with an app-owned presentation callback, not a fully YAML-declared UI event. Source-backed inspection checks cover the native action-to-resource path.

On December 10, 2026 MYT, an isolated ordinary Tori browser workspace used an actually configured and authorized GLM development connection through VICT–Mastra (`glm-5.3-flash`). It produced an expected fresh response. Rename, Archive and Restore kept the same chat and original real reply. Settings → Agents → Tori → Save draft showed “Draft saved” and explicitly kept the draft out of replies until Apply. No existing workspace content was changed or copied. ChatGPT was not configured in this workspace. The signed-in and simulated review lanes remain separate. No keys or private prompts are recorded here.

Inline versioning is not exposed: signed upstream native methods cannot fork before the first message, enforce a 100-parent lineage limit, and cannot reliably resume an invisible pending branch after abrupt exit. Mid-history isolated tests do not qualify the full screenshot journey. Permanent deletion is not exposed: synthetic confirmation and restart proof do not qualify the actual chat, control and branch erasure boundary.


### Upstream release gate for inline versions

The independent installed-package check of VICT–Mastra candidate `9317acf` passed for mid-history edits, nested history isolation, branch-local Stop, and reopening a completed branch. Its model was deterministic; it does not qualify live inline versions.

Mastra's [native branch contract](https://mastra.ai/reference/memory/branchThread) and [upstream implementation](https://github.com/mastra-ai/mastra/blob/da0a4a9b602025e0a9e3e255fdc9551699eafd8d/packages/memory/src/index.ts#L2027-L2201) still require an inclusive existing message and persist a pending record before finalizing it. Our exact-package interruption test left a hidden pending child that blocked retries. A fresh thread is not part of the native lineage and is not a substitute for editing the first message.

Exit criteria: use a supported native before-first cutoff and authenticated, idempotent branch creation that recovers after restart. Run the installed Foundry checks, then demonstrate first-message and nested edits with a real provider in one chat, previous/next restoring the exact original reply and continuation, restart preserving the active version, and Stop affecting only its target run. Add no Tori-specific depth ceiling; respect the upstream limit explicitly. Do not promote branch-aware deletion until its lineage and retention behavior is verified.

### Revised thinking UI

The integrated browser build already imports and renders the stock VICT Reasoning component from the scoped VICT–Mastra event projection. Six installed reasoning regressions passed; an isolated in-app browser showed the fixture summary during a run, cleared it on completion, and showed Response stopped on a separate turn. That was a synthetic UI check, not evidence of live reasoning. The original Stage 01 build has a separate real GPT-6.2 Sol incremental-summary and Stop qualification. The latest combined GLM workspace does not have the eligible ChatGPT connection configured. Keep live retest open: on the exact revised build, observe two independently visible updates in one active turn, then a separate Stop with non-empty summary visible. Verify unsupported providers do not display synthetic reasoning. Do not persist summary text or build a new component or decoder.
