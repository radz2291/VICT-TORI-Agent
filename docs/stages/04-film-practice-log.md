# Stage 04 — Self-evolution with Film Practice Log

**Status:** Owner selected Film Practice Log as the reference feature. Owner also requires a Stage 4 live-provider qualification check and real installed extensions for all feature-level acceptance demonstrations. See the MyTingkap preview handoff below for the current implementation and review boundary.

**Baseline:** [merged Stage 3](https://github.com/radz2291/VICT-TORI-Agent/commit/774cb6d450dc18925ce76427e289c49d07be0798); recheck remote main and load [AGENTS.md](../../AGENTS.md), [master specification §7](../architecture/MASTER-SPEC.md#7-how-tori-changes-itself), [A8](../architecture/MASTER-SPEC.md#8-vict-amendments-and-limits), the [Foundry stage gate](../architecture/FOUNDRY-STAGE-GATE.md), and [Tori's extension-builder skill](../../.agents/skills/tori-extension-builder/SKILL.md). The Decision Log example's technical requirements carry over; only the product being built changes. Use [VICT App Foundry at the current pinned baseline](https://github.com/radz2291/vict-02/tree/4bfac02691539cb9f02aef3b7753a1030e99b2cf/.agents/skills/vict-app-foundry) with the exact 19 archived packages/lock; qualify any pin changes separately.

## Product acceptance: what Radzi does

1. In ordinary Tori chat, ask: “Build a Film Practice Log. Let me record what I practiced, what worked and why, and my next experiment. Let me log from chat or a form and see my practice days.” The supported builder tool must receive and act on the typed request. Show the proposal, access, baseline and progress. The builder must produce a real candidate, not merely describe a prebuilt showcase. An isolated deterministic provider may run this full walkthrough for repeatable evidence.
2. Open the isolated candidate. Try a stock VICT form, recent entries, a practice-day view, and the next-experiment detail. Use fictional filmmaking notes, including a shot timing trial. A session counts by its practiced date, not by clips generated or by duplicate submissions. Optional scene/project or source link can help turn a discovery into a repeatable experiment. No video upload, client footage, video-provider connector, reminder, or public site is required.
3. Review readable declarations and diff, requested access/data impact, actual preview and independently checked evidence. Give a separate owner approval for the exact isolated candidate. Only the trusted operator can activate it. Builder/self-approval, altered candidates, changed grants/evidence, and changed base selection must fail safely.
4. In the approved disposable installed workspace, use the newly built extension from a standard chat and its form. A **new typed action** validates and records the entry as a distinct artifact type through the broker. See the same entry on the workspace page after reload/reopen, along with its original chat context where appropriate. Compare the installed release/occurrence and receipts with the approved artifact. Preserve normal chat and prior extensions.
5. Disable through Tori’s shared Settings; extension UI/actions disappear without deleting records. Re-enable makes eligible existing UI visible in its original context without replaying work or making a stale binding executable. Demonstrate a governed rollback to a compatible prior selection, verify data/history retention and no silent loss, and prove recovery after a controlled preparation/selection interruption.

## What counts as proof

- **Extension-only product acceptance:** The Stage 4 builder is itself a shipped Tori extension. Film Practice Log must be generated and installed as a separate extension through the normal Tori composition, approval, and enable/disable lifecycle. Any feature used in an acceptance demonstration, including negative or recovery fixtures that represent a feature, must be packaged as a real extension. A core-wired demo, hidden route, custom mock renderer, or handwritten bypass is not a pass. Unit/integration runners and test drivers may support verification, but are not product features or substitutes for installed extensions.
- **Stage 4 live-provider proof is required; the whole walkthrough need not be live.** Run one focused qualification on an explicitly approved live model route in the isolated workspace with fictional inputs. Show a real provider response invoking the declared builder action in ordinary chat and generating or advancing a real Film Practice Log candidate, with the native receipt and durable candidate state. No scripted tool invocation or just text describing a mock. The full propose → preview → owner approval → activation → write → rollback walkthrough, race/refusal tests and regressions may use deterministic providers; label every result. The live check need not repeat every step. No approved live route means this specific Stage 4 check is HELD; continue independent checks. Do not keep keys or raw private payloads in evidence.
- **Six Foundry instruments:** Briefing reads the actual selected release and reports unknown or stale coverage. Trace follows UI/control → typed action → worker/broker → artifact and authentic receipt. Scaffold authors the candidate module/binding using installed catalog and native composite tools; Playbooks expand a pinned qualified pattern with validated inputs and no implied grants. Operator uses supported draft/check/simulation/ChangeSet/release operations and reads back the selected occurrence. Healer diagnoses a real failed binding, proposes and verifies a repair, and proves a failed repair cannot disturb the serving selection. Record commands, coverage and outputs for each; no core or framework bypass.
- **Out-of-process isolation:** The candidate worker runs outside the serving host with a scoped identity, disposable storage, pinned dependencies and enforced filesystem, network, credential and resource restrictions. The broker exposes only authorized typed effects. Verify successful native record save, cross-workspace/ungranted refusal, and containment on the selected host. Generated material cannot change the harness, inject browser or host code, reach production data, alter policy, install a trusted bridge, or approve itself.
- **Review and authority:** Preserve Stage 1–3 behavior, rerun scoped regressions and the stage limits audit. Separate author and verifier; use the exact GitHub SHA and archive receipt in a fresh consumer install. Record actual browser proof at desktop and narrow/keyboard where material, compatible recovery, independent PASS/HELD/FAIL and what App Map cannot prove. Owner review is separate from implementing, GitHub main merge, and live deployment. No change to Vercel/Supabase, production schema or hosting is authorized here.

## Tracking and delivery

Rolladice Work **TORIS4** holds the shared Foundry standard and worker tickets. The Codex lead owns baseline, integration and evidence, delegates disjoint work, posts updates on the project, and stops at review or at a demonstrated unsupported boundary. GitHub is canonical for declarations, code, stage state and receipts; workers link their exact candidate revisions. Do not start Stage 5 or merge/deploy from this planning handoff.

## MyTingkap preview handoff · 11 December 2026 MYT

The native Windows **Build → saved candidate → Try form** preview is ready for owner review on `codex/stage04-mytingkap-native-preview`. [Reviewed implementation](https://github.com/radz2291/VICT-TORI-Agent/commit/e7c74c1941af3656a727b93748b83d79831babcb) · [Windows evidence](../evidence/04/mytingkap-native-preview.md). The detached form, scope refusals, native Settings decision and recovery checks passed with synthetic data. The owner opened the review gate by requesting a working preview. Owner acceptance and release decisions remain open.

## MyTingkap live qualification · 13 December 2026 MYT

The owner requested one ordinary chat with real GLM on the reviewed Windows preview, followed by the real Builder candidate and a stock Try form save. [Windows live handoff evidence](../evidence/04/mytingkap-live-glm.md). Live GLM completed the ordinary chat Build. The exact generated candidate saved a fictional entry through its stock form in a separate detached in-app tab. The running earlier launcher refused Try form in the original live tab. The corrected callback passed the Windows browser regression and independent review. The single-tab follow-up is recorded below. [Windows live evidence](../evidence/04/mytingkap-live-glm.md#13-december-2026-myt--live-build-and-detached-save)

## Engineering closeout · 13 December 2026 MYT

**PASS on MyTingkap.** Live GLM in ordinary Tori chat produced the exact sealed candidate on the corrected launcher. The same in-app tab opened Preview and Try form, saved a fictional entry, then reopened the same trial after reload. Read-back matched one detached broker record, and the serving selection was unchanged. All 29 scoped Stage 1–3 regressions passed with zero skips. The six Foundry checks and release gates are reconciled in the [closeout evidence](../evidence/04/mytingkap-closeout.md).

[Draft PR #7](https://github.com/radz2291/VICT-TORI-Agent/pull/7) is ready for integration review. Owner acceptance, main merge, lasting installation and deployment remain open.

## Owner review follow-up · 13 December 2026 MYT

The isolated MyTingkap repair shows an inline Source link error for malformed or plain HTTP links, preserves the form draft, and tells the user separately when the trial expires. A valid HTTPS link and a blank optional link both saved. The original owner Save response remains unverified. [Repair and browser evidence](../evidence/04/source-link-validation.md).

**Step 2 remains open for pre-approval history.** The saved candidate's Try form cannot show recent entries, distinct practice days or next-experiment detail. The stock List fixture used a separate disposable Settings selection. Owner acceptance remains open.

## Pre-approval trial history · 13 December 2026 MYT

**Engineering verification passed for step 2.** On native Windows the stock Try form shows recent test saves, one distinct date after two saves on the same day, and the latest next experiment. The stock List reads through the exact, short-lived trial. The Codex in-app browser has a new owner preview built from the earlier candidate's saved brief. The earlier candidate is bound to a different Builder release. [Browser, authority and candidate evidence](../evidence/04/preview-history.md). Owner acceptance remains open.

## One-shot Send guidance · 13 December 2026 MYT

The original one-shot Film Practice Log Build had already consumed its live permission when a new Send attempt was reported. The isolated repair explains the single-request limit and turns off Send when the preview enters review-only mode while keeping the draft editable. The saved Film Practice Log review was reopened separately. [Diagnosis and verification](../evidence/04/one-shot-send-review.md).

## Integrated MyTingkap owner review · 13 December 2026 MYT

The next review candidate assembles the ordinary Stage 0–3 workspace and Stage 4 Builder in one fresh native Windows session. Ordinary chat can request a new candidate. Preparing it waits for the owner's separate VICT tool decision. The trial still has the stock form and isolated history from PR #8. Live integrated verification is pending owner provider setup. [Assembly, exact proof and review gates](../evidence/04/integrated-owner-review.md).

### Owner provider check

The integrated workspace has the owner-configured GLM route enabled. The ordinary live reply and fresh Daily Reset request failed before any tool invocation. A separate deterministic integrated fixture completed the supported Daily Reset dated log, including explicit preparation approval, Save and history. The app is open at Models & providers. [Observed provider result, morning steps and relaunch](../evidence/04/integrated-owner-review.md#morning-handoff--13-december-2026-myt).

The controlled Windows comparison reproduced the same successful reply, rejected request and stream failure states in both launchers. The integrated launcher also processed a scripted GLM tool response through explicit Builder preparation, Preview, Try form and isolated history. Live integrated chat and Build remain open. [Paired provider comparison](../evidence/04/integrated-glm-route-comparison.md).

## Compiled Stages 0–4 owner review · 14 December 2026 MYT

The integrated Windows successor passed the compiled browser lifecycle with scripted provider responses. One disposable app staged and previewed Daily Reset, selected it on exact Settings approval, wrote through the installed form and a separately approved chat action, and retained records across disable/re-enable and compatible rollback. Independent source review passed on the tested executable. The earlier live Film Practice Log proof remains valid for its one-shot launcher. Live chat and a fresh build on the integrated executable remain open, along with owner acceptance. [Lifecycle, assets and exact executable](../evidence/04/integrated-lifecycle.md).

## Standard Z.AI API review · 14 December 2026 MYT

The isolated integrated Windows launcher now has an explicit standard Z.AI API option. The pinned VICT Mastra route passed the controlled native and compiled browser tests, including streamed Builder and record calls, separate installation approval and rollback. Existing Coding Plan launch and the exact one-shot permit regressions passed. Live standard API verification and owner acceptance remain open. [Exact executable, assets and launch procedure](../evidence/04/standard-zai-review.md).

## Cumulative provider catalog review · 14 December 2026 MYT

The owner reported missing provider and setup options in the single-provider launchers. The cumulative Windows entry restores the exact accepted Settings catalog from VICT–Mastra, including 316 API-key choices and ChatGPT account sign-in. Ordinary chat remains available to enabled models across the catalog. The existing extension chat route qualifications apply separately. Native and rendered browser checks passed catalog parity and the governed lifecycle with intercepted responses. Review is on executable `605bfca674c29c24ec0758201ab279f5f64c5f9f`. Live verification on this exact assembly and owner acceptance remain open. [Catalog, assets and owner handoff](../evidence/04/cumulative-provider-catalog.md)
