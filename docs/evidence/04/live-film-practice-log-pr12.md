# Live Film Practice Log qualification on MyTingkap

**PASS · 14 December 2026 MYT.** The cumulative Stages 0–4 executable `a22963d42c446a5e5e9f17e3c8862149e8d15429` ran on native Windows with Node 24.22.3. This run satisfies the focused Film Practice Log live-provider requirement in the [pinned Stage 4 spec](https://github.com/radz2291/VICT-TORI-Agent/blob/9c20de1313af34b13ec3df4d53d821e6d2acf363/docs/stages/04-film-practice-log.md#what-counts-as-proof). The live [Daily Reset walkthrough](native-builder-skill-live.md) separately satisfies the D14 example.

The running app used VICT–Mastra source `1dc0153b383a3c59b0816cebfbd88c9abe04a660`, Mastra Core `1.88.0-alpha.10`, and the verified 19-archive set `sha256:225e26f11d632741ac6f368faa29661f8c46acfb0a560192aa72cb1f7213e895`. The 22-asset browser manifest digest was `sha256:9df988d5d8926da502f1f94f9eabd95100d80f2f1583586b230a01e15ffce4f6`. [Exact build and pin record](native-builder-skill.md)

| Step | Observed result |
| --- | --- |
| Ordinary Chat | In the Codex in-app browser, a fresh chat named **Stage 4 Live Test — Film Practice Log** selected `glm-5.3-flash` on the existing approved Z.AI Coding Plan connection (`mastra-api:zai-coding-plan`). One user Build message asked for a fictional filmmaking practice log with date, what was practiced, what worked and why, the next experiment, optional scene/project and HTTPS source link, and dated history. The turn was admitted at 12:39:40 MYT and completed. |
| Native skill | The exact turn recorded successful `search_skills`, `load_skill` and `skill_read`. The stored load result confirmed installed `tori-extension-builder`, revision `sha256:6f0bbb1d8aec221ded24705db97f84b6193e20d6b66cbbdd29a63c8698115f1d`. |
| First Prepare | One `tori_builder_prepare` request started at 12:39:54 MYT, waited for the visible **Prepare candidate** decision, then completed at 12:40:12 MYT. The turn recorded zero failed Prepare events. |
| Sealed candidate | **Film Practice Log**, candidate `a0dd859377c1ce4c5e820b23398426ce`, revision 1, tree `sha256:4251a0a45e56fb02878b930e29616bc31a5153053d445462902e7b2c32622b8f`. The handoff and staged record matched the candidate and revision. The typed `candidate.prepare` receipt matched that candidate and native run. Prefixes `run_a5b6ed20` and `416a1576-a57`. |
| Preview → Try form | One fictional entry dated 14 December saved successfully with **Source link** blank. **Saved records** showed the entry, one distinct date and the latest experiment. Reloading the same tab and reopening Try returned the same history and candidate digest. The disposable broker contained exactly one matching append, prefix `5f8cc3f0-49d`. |
| Serving authority | The app stayed on `v1_f4147d741ee6bf85d76bae1c8f85421b36088c4b2428d41e9fe3db362987f078`, occurrence 2, and Settings revision 2. The Film Practice Log install target was absent from the selection ledger. The Film Practice Log and prior Daily Reset had zero serving appends. The saved Daily Reset candidate receipt was still present. |

The browser performed the live chat and save. Read-only checks correlated the single test turn, native skill result, handoff, candidate staging, broker receipts and selection ledger. The trial used fictional material. The existing connection stayed in the app and no credentials or private transcript were captured.

## Reported Prepare failure and controlled verification

The quoted “first attempt hit a validation error” line matched the PR #11 turn admitted at 09:35:06 MYT on `605bfca674c29c24ec0758201ab279f5f64c5f9f`. Its three `tori_builder_prepare` failures returned generic `vict-contract-rejected` outcomes at 09:35:15, 09:35:25 and 09:35:29 MYT. The original diagnosis traced the rejection to invalid field names. The tool schema omitted the pattern and returned generic feedback. PR #12 advertises the existing field-name rule and returns a structured field path with a repair hint. [Field-name diagnosis and correction](builder-field-name-rejection.md)

On the same PR #12 executable and compiled Windows assets, two separate disposable provider-intercepted commands exited 0.

```powershell
& $toriReviewNode test/host/stage04-provider-route-parity.proof.mts integrated lifecycle var/browser-build $toriReviewWorker --owner-catalog
& $toriReviewNode test/host/stage04-provider-route-parity.proof.mts integrated browser-lifecycle var/browser-build $toriReviewWorker --owner-catalog
```

- A valid tool invocation prepared a candidate on the first attempt. The fixture covered two same-date Try entries, authorized installation, installed form and chat writes, disable/re-enable and compatible rollback.
- An invalid field name produced `VICT_TOOL_INPUT_INVALID` with a repair hint containing `practiceDate`. The response omitted the supplied invalid value. The broker and staging count were both zero at refusal. The corrected brief prepared successfully. The browser fixture also passed trial reload, desktop and narrow layout, the restored provider catalog and the warm chat after Builder disable.

## Remaining review lanes

- **TORIS4-009.** The focused live Film Practice Log criterion has evidence on the exact cumulative executable. The owner can find the saved candidate in **Stage 4 Live Test — Film Practice Log**. After the 15-minute Try lease expires, reopen **Preview Film Practice Log → Try form** to start a new isolated trial.
- **TORIS4-008.** The earlier installed Film Practice Log has controlled Linux Healer evidence on `4f9f6562eefb4c22ce59a630ba22917e992fcd8c`. Two checks passed, covering a failing binding, unchanged serving selection after failed verification, and governed compatible rollback with history retained and a subsequent write. The current Windows executable has controlled lifecycle rollback evidence. Its real Healer fault and recovery walkthrough remains unverified. [Healer recovery evidence](healer-recovery.md)
- **TORIS4-010.** The earlier exact Linux independent suite passed 45/45 on `5237238cae1accd43d9f6469afb685781ce8cc66`. PR #7 also has independent Windows evidence for its corrected one-shot build. The PR #12 source authority review passed. A fresh independent installed-candidate lifecycle run on this exact cumulative executable is still open. [Independent Linux verification](independent-stage4.md) · [Earlier Windows verification](mytingkap-closeout.md) · [PR #12 source review](native-builder-skill.md)

The app remains in draft review. Owner acceptance and any installation decision are open.
