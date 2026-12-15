# R0 integration and post-merge review

**15 December 2026 MYT. Keep the two source merges. The focused correction has passed installed, controlled-provider verification; the live-account check for the corrected Daily Brief remains separate.** This is the closure index, not authorization to start revised Stage 04 or to change the owner's installation.

## Exact integrated source

| Order | Repository | Previous main (rollback reference) | Integrated commit and tree |
| --- | --- | --- | --- |
| 1 | `radz2291/vict-02` | [`55d64f119dfd694bbd4c5031fc4a97862c7e5c8b`](https://github.com/radz2291/vict-02/commit/55d64f119dfd694bbd4c5031fc4a97862c7e5c8b) | [`69fe05b84f03ceeb038df54e47dc30ebb43ecee2`](https://github.com/radz2291/vict-02/commit/69fe05b84f03ceeb038df54e47dc30ebb43ecee2), tree `c1439f27516e79d58c629f14660a03a65859667f`; [PR #11](https://github.com/radz2291/vict-02/pull/11) |
| 2 | `radz2291/VICT-TORI-Agent` | [`774cb6d450dc18925ce76427e289c49d07be0798`](https://github.com/radz2291/VICT-TORI-Agent/commit/774cb6d450dc18925ce76427e289c49d07be0798) | [`1fe2086ebd1426fd89f1648661b2c0244b06958d`](https://github.com/radz2291/VICT-TORI-Agent/commit/1fe2086ebd1426fd89f1648661b2c0244b06958d), tree `25f7da53f359ff8f62d3b5597ddec31247b81389` |

Both were verified on GitHub after normal fast-forwards, upstream first. The [VICT PR Foundry check](https://github.com/radz2291/vict-02/actions/runs/49441964506) and [VICT main Foundry check](https://github.com/radz2291/vict-02/actions/runs/49442268914) passed. The stable VICT lock is unchanged. The opt-in Tori alpha is `0.4.0-r0.alpha.3ab4301a`; see [framework intake](framework-intake.md), [the active app manifest](../../../vendor/r0/manifest.json), and [the 14-package receipt](../../../vendor/r0/framework-package-receipt.json) for source, build, lock and integrity boundaries. Tori installs official registry Mastra Core; it does not distribute a rebuilt Core archive. No deployment, package publication, history rewrite or owner workspace change occurred.

## What the integrated candidate proved

| Evidence | Scope |
| --- | --- |
| Clean, locked exact package and source verification | Windows and Linux clean install/build and existing specified regression suites. Independent VICT comparison reproduced all 14 coordinated packs; the exact Tori lock SHA-256 is `5dab21b35f5006f3552ad25a31c98241cb2cfcc477ff86cac75ec4e1eabce162`. External extension authoring is separate from the retired in-app Builder; earlier authoring walks on a different lock retain only their original scope. |
| Real ChatGPT Plan | A fresh isolated test connection on the exact Windows candidate returned fictional replies; the approved Thinking summary and reply were retained after full process restart. This was chat, not populated Daily Brief. |
| Real Z.AI Coding Plan GLM | In a separate fresh isolated workspace on the same source and lock, `glm-5.3-flash` emitted Thinking and invoked a real Scene Review card. The standard card choice “Widen the composition” and Thinking were readable after full process restart. This was Scene Review, not a live Daily Brief entitlement. |
| Installed fixtures and negative controls | Synthetic/provider-intercepted cases covered route eligibility, cancellation and revocation, profile/source pin refusal, scheduler recovery and other host regression behavior. The earlier simulated Daily Brief chat demonstration does not prove eligibility on a standard live route. |
| Independent post-merge check | Confirmed both GitHub commits, the unchanged VICT stable lock, 103 opt-in profile path identities, 14 coordinated packs and 1,072 entries plus four other local archives, and 28 focused tests. This review did not rerun the live accounts, full build, or installed Core byte comparison; its Daily Brief reproduction used synthetic surrounding authority and transport. |

## Post-merge corrective evidence

These proofs run on the corrected Tori source, not on the previously merged executable. They install the same exact R0 package set. They do not use an owner account or provider credential.

| Finding | Corrected behavior and proof |
| --- | --- |
| Populated Daily Brief fails on ChatGPT Plan | [Standard local host proof](../../../test/host/r0-ordinary-daily-brief.proof.mts) exercises the ordinary sign-in callback, signed fictional OAuth grant, installed model adapter, and intercepted Responses transport. Run now and the native polling timer each complete a populated summary. The same proof's populated Run now failed with HTTP 503 on untouched Tori `1fe2086`. No tools or owner chat are sent by the summary turn. |
| Cutoff and current authorization | [Controlled boundary and authorization test](../../../test/host/r0-daily-brief-standard.test.mts) covers empty activity with no model call, an exclusive start and inclusive end, rejecting expired consent and authority revoked before token use, and no replay of a scheduled effect on repeated tick or cold reopen. The model callback checks the admitted extension and policy epoch, caller, native release and selected connection/credential revision again at use. |
| Standard chat invocation | [Ordinary chat proof](../../../test/host/r0-ordinary-daily-brief-chat.proof.mts) offers the native action only on the qualified Z.AI Coding Plan `glm-5.3-flash` route, with the same extension and action approval. Unsupported routes and unapproved or disabled extensions receive no tool. Disable/re-enable before invocation prevents nested dispatch; revocation of an in-flight summary does not add completed Activity. Its transport is intercepted, not a live GLM entitlement. |
| Scheduled Job Check and the maintainer handoff | [Schedule regression](../../../test/extensions/scheduled-job-check.test.mts) compiles the active R0 kit and separately refuses the incompatible historical kit. [Framework intake](framework-intake.md) and the [extension skill](../../../.agents/skills/tori-extension-builder/SKILL.md) use the active snapshot and install, pin verification, and build commands. Clean Linux installed proof verified 408 packages, all 19 pins and 2,555 installed Core members across six package owners; the Vite build passed. |

**Release boundary.** Retest the corrected Daily Brief with live ChatGPT Plan and live GLM only in a separately authorized isolated workspace before claiming live parity. The earlier live chat and Scene Review evidence remains valid for its original scope. The repair does not change the coordinated VICT package set, start revised Stage 04, or authorize a deployment, publication, or change to the owner's workspace.

## Branch disposition and safe rollback

| Line | Disposition |
| --- | --- |
| Both `r0/foundation-consolidation` branches | Exact integrated source references; retained. |
| [Original Tori Builder experiment at `2e9af68`](https://github.com/radz2291/VICT-TORI-Agent/tree/2e9af681a4792d5935ca05f6c7d954ec97735543), [PR #15 and stacked #7–14](https://github.com/radz2291/VICT-TORI-Agent/pull/15) | Experimental or historical evidence, not a standard install, not bulk-merged. Keep the implementation and evidence without activating it. |
| Tori [shell proposal #2](https://github.com/radz2291/VICT-TORI-Agent/pull/2) and [R0 planning #16](https://github.com/radz2291/VICT-TORI-Agent/pull/16) | Separate historical proposal and planning record; no implied acceptance or merge. |
| VICT [CF03](https://github.com/radz2291/vict-02/tree/4bfac02691539cb9f02aef3b7753a1030e99b2cf), [#6](https://github.com/radz2291/vict-02/pull/6), [#7](https://github.com/radz2291/vict-02/pull/7), [Windows storage lineage](https://github.com/radz2291/vict-02/tree/810b647b90fcc47b5077184b1d1b88a90964e4a5), [#8](https://github.com/radz2291/vict-02/pull/8), [#9](https://github.com/radz2291/vict-02/pull/9), [#10](https://github.com/radz2291/vict-02/pull/10) | Retain as source/provenance and compare behavior individually. The maintained opt-in source profile replaces the old package-overlay path. No inherited PR or sibling's unique behavior is deemed merged just by ancestry or naming; use the [source inventory in the R0 stage plan](../../stages/R0-foundation-consolidation.md#2-verified-starting-inventory). |
| Pre-R0 vendor and recovery artifacts | Historical evidence only; not valid inputs to the ordinary R0 install. Do not restore or redistribute retired Core archives. |

For a correction rollback, use the exact integrated Tori baseline and its exact VICT package binding in a **new isolated checkout and workspace**. For pre-R0 comparison, use the two previous main SHAs above and an appropriate isolated historical fixture. Keep Git history, the coordinated package lock and exact selection evidence intact. A source revert, deployment, workspace downgrade, credential transfer, or backup/restore of real owner data is a separate operation; do not assume an older install can open a newer workspace or bypass a release-selection refusal. No live rollback or migration was attempted.
