# R0 — Foundation Consolidation

**14 December 2026 MYT · Version 1.0 · Consolidation specification for owner review and agent handoff**

**Current disposition (15 December 2026 MYT):** Keep the integrated VICT and Tori source. [Tracked closure and post-merge review](../evidence/R0/closure.md) records the exact merges, proven behavior, residual Stage 02 Daily Brief gates, and rollback boundary. The focused correction passed installed controlled-provider verification. The live-account Daily Brief check on corrected source is a separate gate. Earlier plan steps and original intermediate owner reviews below remain historical, not instructions to restart R01. Revised Stage 04 is not authorized.

## 1. Owner direction and intended outcome

Tori Stages 00–03 are accepted and are the product baseline. The original Stage 04 was implemented cumulatively on a separate branch, but its latest revision has not passed every required product gate. The owner has decided not to make an internal, self-modifying Builder a requirement of the standard application. Preserve that work and its discoveries as an experimental line. Future extensions will be authored and tested externally using VICT Foundry and Tori's maintained extension-builder skill, then installed through the normal governed extension lifecycle.

The immediate problem is **source-to-package divergence**, not a shortage of features. Tori consumes working VICT archives built from several source checkpoints, distribution overlays and a later upstream branch chain. Some source checkpoints are missing from GitHub. Merging the visible pull requests alone would not reproduce the current installed framework.

R0 restores one authoritative, reproducible framework and one cumulative, clean Tori application. It is a one-time recovery stage before the revised product roadmap, not a rewrite, an internal Builder repair programme, or a feature sprint.

The owner should receive:

- A unified VICT source baseline, containing all retained framework improvements and their tests, from which the complete Tori-consumed VICT package set can be built.
- A clean Tori baseline that preserves accepted Stages 00–03 behavior and selected, independently qualified general-purpose improvements from experimental Stage 04. The internal Builder is absent from normal product operation.
- One reproducible install/launch path, with exact source, dependency, package and build provenance; a fresh agent must not depend on a previous developer's workspace or patched node_modules.
- A disposition ledger for every relevant branch, PR, local source checkpoint, patch and consumed archive. No loss of valuable work or undisclosed functional regression.
- Updated Foundry and Tori extension authoring guidance, independently qualified through the actual installed application, and a clear next-stage handoff.

**Scope and authority:** This document records the plan. It does not claim the reconciliation, builds, tests or merges have occurred. The first execution task is a read-only inventory and an integration proposal (R01). Do not start source reconciliation, merging, publication, production deployment, owner-data migration or provider calls from a specification commit alone. Obtain owner approval at the stated review boundaries. Previously accepted product behavior, authority, privacy, full-content policy D11 and UI requirements remain in force.

## 2. Verified starting inventory

The following is a GitHub/source inspection snapshot from 14 December, not a runtime certification. Recheck every remote head, PR base/head and local worktree before beginning; record drift rather than silently substitute a new tip. Use full commit identities for evidence.

### Tori repository — radz2291/VICT-TORI-Agent

| Source | Exact revision and significance |
| --- | --- |
| Accepted product main | [774cb6d450dc18925ce76427e289c49d07be0798](https://github.com/radz2291/VICT-TORI-Agent/tree/774cb6d450dc18925ce76427e289c49d07be0798) — Stages 00–03, approved ordinary product baseline. |
| Cumulative experimental Stage 04 | [codex/stage04-thinking-with-tools](https://github.com/radz2291/VICT-TORI-Agent/tree/2e9af681a4792d5935ca05f6c7d954ec97735543) — 2e9af681a4792d5935ca05f6c7d954ec97735543, 131 commits ahead of that main and zero behind at inspection. Includes earlier integrated Stage 04 and newer Thinking changes. Not automatically qualified. |
| Current experimental review | [PR #15](https://github.com/radz2291/VICT-TORI-Agent/pull/15) and preceding stacked draft PRs #7–14. Preserve these and trace changes not included in the cumulative tip. |
| Shell governance proposal | [PR #2](https://github.com/radz2291/VICT-TORI-Agent/pull/2), open at inspection. Separate documentation proposal, not a merged product feature or an authorization to redesign the shell in R0. Reconcile with accepted UI instructions and any later owner decisions. |

The exact [Stage 04 Thinking consumer evidence](https://github.com/radz2291/VICT-TORI-Agent/blob/2e9af681a4792d5935ca05f6c7d954ec97735543/docs/evidence/04/thinking-with-tools-consumer.md) uses intercepted provider traffic. The signed-in owner instance was left on an earlier review build. Earlier real-provider and Windows results retain their original scope. Do not transfer them to the newest candidate by branch ancestry.

### VICT repository — radz2291/vict-02

| Source | Exact revision | Relationship / disposition to investigate |
| --- | --- | --- |
| main | [55d64f119dfd694bbd4c5031fc4a97862c7e5c8b](https://github.com/radz2291/vict-02/tree/55d64f119dfd694bbd4c5031fc4a97862c7e5c8b) | Existing framework main; preserve other consumers. |
| CF03 Stage 06 | [4bfac02691539cb9f02aef3b7753a1030e99b2cf](https://github.com/radz2291/vict-02/tree/4bfac02691539cb9f02aef3b7753a1030e99b2cf) | 20 commits ahead of main, zero behind. Qualified CF03 source handoff; not a main merge or public release. |
| Stage 01 input policy | [4cf044268ec78b330c59e410addcd1431848cc1d](https://github.com/radz2291/vict-02/tree/4cf044268ec78b330c59e410addcd1431848cc1d) | [PR #6](https://github.com/radz2291/vict-02/pull/6); one commit on CF03 Stage 06. Retain configurable admission and security behavior. |
| S4 native governed skills | [1dc0153b383a3c59b0816cebfbd88c9abe04a660](https://github.com/radz2291/vict-02/tree/1dc0153b383a3c59b0816cebfbd88c9abe04a660) | [PR #7](https://github.com/radz2291/vict-02/pull/7); directly based on old main, not CF03/PR #6. |
| S4 guarded Windows storage | [810b647b90fcc47b5077184b1d1b88a90964e4a5](https://github.com/radz2291/vict-02/tree/810b647b90fcc47b5077184b1d1b88a90964e4a5) | Descendant of skills; the observed delta is a packing script. Recover the actual guarded storage semantics in maintained source, not just the overlay mechanism. |
| S4 Coding Plan wrapper source | [3dfe3475319c42aa29c2d629a242f7608f2c63f5](https://github.com/radz2291/vict-02/tree/3dfe3475319c42aa29c2d629a242f7608f2c63f5) | [PR #8](https://github.com/radz2291/vict-02/pull/8); sibling branch off Windows storage. Compare against later wrapper source and tests. |
| S4 ChatGPT plan/provider capability work | [27bba9efb3ed0a8d9f63b414e9904c40a029d94a](https://github.com/radz2291/vict-02/tree/27bba9efb3ed0a8d9f63b414e9904c40a029d94a) | [PR #9](https://github.com/radz2291/vict-02/pull/9); descendant of Windows storage, four commits ahead of it at inspection. |
| S4 provider Thinking with tools | [18ebba28f22481d788aaeed874840b876024a908](https://github.com/radz2291/vict-02/tree/18ebba28f22481d788aaeed874840b876024a908) | [PR #10](https://github.com/radz2291/vict-02/pull/10); descendant of provider work. The revision named by the cumulative Tori Thinking receipt. |

The confirmed upstream branch ancestry is:

```mermaid
flowchart TD
    M["VICT main · 55d64f1"] --> C["CF03 Stage 06 · 4bfac02"]
    C --> I["PR 6 · input policy"]
    M --> S["PR 7 · native skills"]
    S --> W["Windows storage"]
    W --> P["PR 9 · provider capabilities"]
    P --> T["PR 10 · Thinking with tools"]
    W --> Z["PR 8 · wrapper source"]
    C -. "source checkpoint / local work" .-> L["Stage 01 recovery"]
    L -.-> D["Stage 02 recovery"]
    L --> A["Stage 01 pinned archives"]
    A --> B["Stage 02 source + dist overlays"]
    D -.-> B
    B --> E["Stage 04 archive overlays"]
    T -. "receipt / selected deltas" .-> E
    E --> F["Cumulative Tori Stage 04"]
```

The dashed lines indicate package lineage/recovery evidence, not verified Git ancestry. All named upstream PRs #6–10 were open, and the five Stage 04 branches unmerged into main, at inspection. PR #8 is not an ancestor of #10, even though #10 includes Coding Plan wrapper changes. Do not infer whether its changes are superseded merely from filenames or the graph.

### Missing source checkpoints and recovery evidence

GitHub commit lookup for the following identifiers returned “No commit found” during the reconciliation review. This is evidence of an unavailable remote lookup, not evidence that the original source is irretrievably lost.

| Recorded source | Recovery anchor |
| --- | --- |
| Stage 01 interrupted response recovery: d74cb149 / d74cb14 | [Stage 01 ordered trace evidence](https://github.com/radz2291/VICT-TORI-Agent/blob/774cb6d450dc18925ce76427e289c49d07be0798/docs/evidence/01/owner-review-ordered-trace.md) and [adapter recovery patch](https://github.com/radz2291/VICT-TORI-Agent/blob/774cb6d450dc18925ce76427e289c49d07be0798/docs/evidence/01/installed-mastra-native-drop-recovery.patch). |
| Stage 01 working source checkpoint: c74be1da1c9ae1ea4c8af57d021c9e9653fed06b | [CF03-to-Stage-01 source patch](https://github.com/radz2291/VICT-TORI-Agent/blob/774cb6d450dc18925ce76427e289c49d07be0798/vendor/stage02/vict-cf03-stage01-checkpoint.patch). The installed Stage 01 archives contain additional behavior. |
| Stage 02 native composition: 74147c3cd4a771ea4b1c102ba6a82d97b1092d8b | [Stage 02 source patch](https://github.com/radz2291/VICT-TORI-Agent/blob/774cb6d450dc18925ce76427e289c49d07be0798/vendor/stage02/vict-stage02-native-source.patch), application dist patches, source tests and [overlay receipt](https://github.com/radz2291/VICT-TORI-Agent/blob/774cb6d450dc18925ce76427e289c49d07be0798/vendor/stage02/overlay-receipt.json). |
| Stage 02 guarded tool completion: 1ec3127287d139f6d1448a6c89d1bb0790e6bd5d | [Mastra source recovery instructions](https://github.com/radz2291/VICT-TORI-Agent/blob/774cb6d450dc18925ce76427e289c49d07be0798/vendor/stage02/mastra-source/README.md), retained source/helper and adapter dist patch. |

Recovery material also includes Stage 01 UI transcript, message-action and feed-tail patches under docs/evidence/01; the [Stage 01 manifest and archive bundle](https://github.com/radz2291/VICT-TORI-Agent/tree/774cb6d450dc18925ce76427e289c49d07be0798/vendor/stage01); [Stage 02 reconstruction scripts and archives](https://github.com/radz2291/VICT-TORI-Agent/tree/774cb6d450dc18925ce76427e289c49d07be0798/vendor/stage02); and [Stage 04 receipts](https://github.com/radz2291/VICT-TORI-Agent/tree/2e9af681a4792d5935ca05f6c7d954ec97735543/vendor/stage04). The Stage 02 README explicitly warns that the merged Stage 01 distribution contains behavior not represented by the recorded source checkpoint. Treat the installed bytes as behavioral evidence; do not replace those packages with an arbitrary earlier rebuild.

### Package lineage

At the two pinned Tori revisions, package.json and package-lock.json consume archives from vendor/stage01 and vendor/stage02; the Stage 04 tip additionally pins the final Thinking-with-tools Mastra adapter archive from vendor/stage04. The same VICT 0.4.0-rc.1 label is used on different bytes. The observed Mastra core pin is 1.88.0-alpha.10; memory 1.43.0-alpha.7; libSQL 1.34.0-alpha.5; schema-compat 1.4.3-alpha.0; the lock also records transitive packages and compatibility overrides. The Stage 01 README identifies local Mastra builds, not public npm versions assumed equivalent by name. The Stage 04 evidence records 19 installed package archives for its consumer. Inventory the actual set, including private/local VICT packages and any third-party modified archives, rather than assume a count or publication eligibility.

Freeze the dependency versions for R0 unless a concrete build/compatibility blocker requires an independently reviewed change. No broad Mastra upgrade is part of R0.

## 3. Execution ownership and sequence

Assign one consolidation lead for both repositories. Recovery, framework, product and independent review work can be delegated to agents with disjoint ownership, but only the lead integrates the cumulative candidate and controls release identity. Track every task against this stage and the same source/behavior ledger. If Rolladice Work is used, create one R0 project or clearly bounded R0 ticket group, with dependent work tied to the integration lead; do not create competing merge trains.

| Work package | Output | Gate before advancing |
| --- | --- | --- |
| R01 · Preserve and audit | Read-only branch, archive, local source, product behavior and evidence inventory; recovery and integration plan | Owner reviews inventory, disposition recommendations, missing sources, recovery order and exact starting points |
| R02 · Recover source | Accessible, reviewed source commits for retained local VICT changes and any necessary compatibility code | Source coverage and tests match the accepted package behavior; unknowns explicitly held |
| R03 · Consolidate VICT | One cumulative VICT source candidate and coordinated reproducible package set | Independent framework, source-provenance and consumer compatibility proof |
| R04 · Consolidate Tori | Standard cumulative Tori candidate using that one framework set; experimental Builder excluded | Exact installed app preserves accepted behavior and selected general-purpose improvements |
| R05 · Qualify and close | Independent end-to-end qualification, release receipts, owner review and controlled main merges | Both mains and consumed package identities agree; fresh-agent reproduction passes; next stage separately authorized |

Prepare an independent verification environment. Worktrees/branches are implementation tools, not independent release authorities. Do not merge in-place on either main while investigating or developing. Preserve existing owner running workspace and credentials. Use disposable workspaces and synthetic records for destructive, migration and recovery tests. Do not rewrite, force-push, delete existing branches, discard package evidence, or close PRs without recording their disposition and appropriate authority.

### R01 — Preserve and audit (first task, read-only)

1. Resolve full remote refs, all open PRs and merge bases, including all stacked Tori PRs and CF03/Stage 01/Stage 04 VICT branches. Enumerate local repositories, branch tips, remotes, worktrees and recoverable commit IDs with owner-provided access. Report dirty/untracked state without altering it. Search local branches, reflogs and Git objects safely; do not export credentials, private chat history, generated owner workspaces or unrelated files. Propose protected archival refs or bundles for recovered source as needed.
2. Record the exact Tori main and Stage 04 cumulative dependency/lock/manifest/receipt inventory. Verify archive hashes and contents; compare base packages and every overlay. Trace all modified or added files and source maps, package entry points, contracts, scripts, dependency pins, overrides and UI changes. Review source patches and dist-only differences; include files added locally but missing from upstream. Investigate any unexplained content difference, not only changes already named above.
3. Establish a **behavior preservation matrix** from accepted Stage 01–03 records, later corrections and selected Stage 04 evidence. Distinguish accepted product behavior, experimental capability, pending/held test, and unrelated older consumer evidence. Preserve real provider catalog/model/authentication behavior, private ordered Thinking and history policy, recovery and scope requirements where accepted. Do not transfer evidence to another executable or provider route.
4. For each upstream branch or local change, recommend KEEP, SUPERSEDED, RETIRE or HOLD, with semantic rationale, exact source, overlap/conflicts, destination and test. Check whether wrapper/source recovery and later Thinking changes overlap. Verify that planned changes to shared framework belong upstream rather than in a Tori-specific layer. Document any provider-specific compatibility boundary.
5. Establish the proposed integration bases, ordered commits and recovery method, package release/version identity strategy, compatibility test coverage, rollback and affected consumers. Include explicit decisions needed from the owner. Submit the inventory and plan before editing source.

Use a single ledger (Markdown or versioned structured data is acceptable). At minimum each row includes: ID; origin repository/branch/commit/patch; consumed package(s), file path(s) and old archive hash(es); behavior/contract and owner decision basis; available source vs recovery required; overlap/dependencies; intended owner layer; disposition and rationale; recovered/consolidated commit and new artifact hash; required tests and exact results; unresolved issue/owner decision. Keep the ledger current through R05. A missing source row is not resolved by dropping it from the list.

**R01 acceptance:** The lead and reviewer can explain the complete consumed package ancestry and the difference between old main, CF03, local overlays and the Stage 04 line. All differences are accounted for as known or explicitly unknown. Unknowns have a recovery plan, not a fictional PASS. Owner approves the recovery plan; no feature work starts.

### R02 — Recover missing source

Prefer recovering the exact original source commits from local Git objects, including reviewed local branches, rather than rewriting them from memory. If unavailable, replay source patches against their recorded base in disposable checkouts. Compare result with the consumed archive and stage evidence. Where only dist differences or source maps survive, reconstruct the smallest equivalent maintained source change and targeted test, explicitly identify it as recovered/reimplemented source and prove behavior; do not invent a historical SHA or claim byte-identical recovery.

Work through the ledger, at least:

- Stage 01 admission/input, model selection, provider compatibility, private Thinking projection, transcript ordering, message edit/branching/lifecycle, cancellation and interrupted-response storage. Recover the actual VICT-owned UI fixes and native transcript action outlet, not a permanent Tori patch of dist files. Retain Tori product choices in Tori.
- Stage 02 native multiple-agent/workflow/schedule composition, application bindings, release selection and guarded tool completion. Inspect both source and application dist patches; preserve Stage 01 seams and effect receipts. Confirm guarded turns do not duplicate transcript or protected effects after interruption.
- Stage 03 native component/host seams, UI contribution lifecycle, questions, artifacts and any fixes actually present in its consumed archives. Do not assume no upstream change merely because no standalone Stage 03 branch was found.
- Stage 04 shared native skills, storage and provider wrapper/capability/Thinking work. Recover packaging-script-only semantic changes in VICT source. Reconcile forked wrapper work against later source; preserve distinct behavior or explicitly supersede it with tests.
- Mastra/local third-party archives and compatibility overrides. Recover exact upstream source/version/build provenance and notices. For unchanged external inputs, record trusted exact artifact identity and reproducible retrieval; for altered code, retain its source and build recipe in the appropriate maintained source location. If a local alpha build cannot be traced, report that as a blocker and qualify an explicitly chosen replacement only after review. Do not substitute a registry artifact just because its version string matches.

Commit recovered VICT work to a scoped upstream candidate with tests and source provenance after approved R01. Preserve evidence linking original and reconstructed changes. No long-term dependency on local dist patches. If a necessary behavior cannot be recovered or proven, hold it; owner approval is needed to retire an accepted requirement.

**R02 acceptance:** Every KEEP row has accessible maintained source and a testable contract, or is explicitly HELD with evidence. Relevant source-recovery diffs are independently reviewed. Source history and archival evidence are intact. Any superseded or retired row has a specific reason, replacement proof or owner disposition. No required KEEP behavior remains held at final closure.

### R03 — Consolidate VICT

Create a dedicated cumulative VICT integration branch from the recorded VICT main, for example codex/r0-foundation-consolidation; choose the name after checking existing refs. The proposed dependency sequence is CF03 Stage 06 → Stage 01 input policy and recovered Stage 01 changes → recovered Stage 02 and any Stage 03 framework changes → reconciled general Stage 04 changes. Use actual source/behavior relationships rather than blindly cherry-picking commits in that order. CF03 may be a fast-forward from the observed main; validate its release scope and latest main first. Reconcile the older-main Stage 04 branches against the recovered CF03-derived baseline. Resolve overlapping files/contracts once, with tests for both old and new behavior. No parallel agent dispatcher, memory store, scheduler, skill loader, or duplicated renderer.

- Preserve backward compatibility for established single-agent and multi-profile consumers, legacy streams, native declarations and shared release contracts. Preserve provider-specific display/continuation boundaries; settings, eligibility and grants are not equivalent. Follow accepted later Thinking retention/privacy decisions; do not reintroduce private opaque state to model input, logs or another session.
- Apply D11 limits policy; preserve actual provider and security limits, owner-configurable policies, full content and until-completion-or-cancel. Test input beyond the old 8,000-character gate and appropriate long-running/tool-count cases without arbitrary application ceilings.
- Build the **complete coordinated VICT package set from the same source candidate**, in clean dependency order with a documented exact toolchain. Include every VICT package Tori actually consumes; distinguish public-release membership from private/local packs. Do not publish new bytes under an existing immutable published version. Select a unique, traceable development release identity and consistent dependency pins; no public npm publish is required. Build notices/licenses, source maps/declarations as applicable, exact source/tree, package versions, artifact hashes, build commands and lock inputs into the release receipt.
- Keep archived previous bundles as rollback/reference evidence, but do not mix stage01/stage02/stage04 modified VICT packages in the new active lock. A fixed local tarball is fine for a development consumer if produced from the one maintained source tree. A manual dist patch or untracked local source is not the release pipeline.
- Run VICT monorepo clean build, strict typecheck, existing applicable suites and focused regressions, release/pack membership checks and clean installed public consumer proofs. Compare original accepted lane against candidate. If archive byte reproduction is not deterministic for historical inputs, compare normalized file content and behavioral equivalence; record a fresh identity and exact digests for the new build. Never assert byte equality merely from version labels.
- Qualify the native Foundry authoring and inspection path with the consolidated packages. Update upstream Foundry guidance for actual changes, not a Tori fork. Prove relevant established consumers, including Quellight compatibility on isolated representative fixtures with its existing semantics and package contract. Do not migrate Quellight, change its source or access its production service/data under R0. Record unsupported hosting or database checks as held rather than substitute a mock pass. Determine which held checks block the selected support claim.

**R03 acceptance:** All retained framework changes live in one accessible VICT candidate. Fresh packages build and install reproducibly from that candidate, with no Tori-side source modifications. Independent reviewer verifies package/member integrity, regression results, authority/recovery and compatibility. One candidate package receipt is ready for R04. Framework main merge is separately governed; prefer qualifying the product against this exact candidate before final coordinated merges.

### R04 — Consolidate Tori

Start from the accepted Stage 00–03 application tree, using the cumulative Stage 04 branch as a reference for selective integration. If the lead recommends an alternative base, demonstrate equivalent preservation and lower risk through the ledger; do not adopt the experimental branch wholesale. Preserve its full source and evidence separately.

| Experimental Stage 04 area | Default disposition for standard Tori |
| --- | --- |
| Native governed skills and JIT discovery/load/reference read | KEEP shared native mechanism where qualified; detach Builder-specific instructions and authority. Do not build the new full Skills centre during R0. |
| Provider capabilities, catalog, standard Z.AI and compatible routes, approved ChatGPT-plan integration | KEEP qualified general-purpose improvements; preserve existing owner provider settings and routes. Verify exact model capabilities/authentication eligibility, no unapproved fallback. |
| Thinking alongside tools and skills | KEEP after exact installed route, ordering, cancellation, persistence/privacy and follow-up tests. Intercepted evidence is not a live result. |
| Guarded Windows storage/worker transport fixes | KEEP shared correctness fixes after source recovery and both target-host checks. |
| Extension lifecycle, UI, recovery and product quality improvements | KEEP generic, necessary improvements; avoid changing accepted UI or adding new feature surfaces. |
| Internal Builder, Prepare/Try/self-authoring workflow, Builder prompts/skill injection and product-specific permission/launcher wiring | RETIRE from normal active application; preserve experimental branch and evidence. Do not leave a hidden callable self-modification action, capability or automatic guidance. |
| Film Practice Log and other Stage 04 example extensions | ARCHIVE as optional reference material; not default installation or R0 acceptance feature. Preserve any existing records; no deletion or live migration. |
| New centralized capability centre, general MCP, workspace expansion, new memory features | DEFER to the revised roadmap. R0 may retain already implemented reusable seams, not create a new feature programme. |

Do not conflate the **repo-local external extension-builder skill** with the experimental in-app Builder runtime. Preserve and maintain the former. The intended flow is external agent → VICT Foundry/Tori authoring skill → tested, versioned native extension package → owner-approved normal installation. The Tori host may validate, approve, activate, disable and roll back extensions under existing authority; it does not generate its own executable code or modify its own framework in ordinary chat.

Replace the active mixed VICT dependency archives with the one R03 coordinated set. Preserve exact upstream pins, hashes and source links in Tori; keep application-specific declarations, settings and domain state in Tori. Remove any active overlay scripts, installer-time dist patching and compatibility workarounds superseded by native source. Keep historical recipes and artifacts available as reference; do not destructively delete them. Maintain the current native Foundry lane, accepted Forest theme, stock component patterns and shell governance decisions already accepted. The unmerged UI proposal remains a separate decision; do not use R0 for a UI redesign.

Update package.json, lock, launch/install scripts, configuration, extension schema/authoring skill, stage/decision and evidence records together. Build one ordinary cumulative app rather than a different launcher for each feature. Verify clean install and restart on MyTingkap Windows and the supported Linux lane with separate disposable state. Confirm an owner can manage providers, agents, chats and extensions via normal Settings. Ensure old state remains readable or explicitly held for a separately approved migration. Do not touch the currently signed-in owner workspace, production deployments or stored secrets.

**R04 acceptance:** A clean Tori candidate consumes only the R03 VICT set, with a real browser entry and reproducible launch. All accepted Stage 00–03 behaviors and retained improvements have an exact evidence row. No active self-development Builder or hidden equivalent; no new mandatory product features; source/lock/renderer/installed description agree within declared inspection coverage.

### R05 — Qualify, merge and hand off

The consolidation is not done when the branches compile. Require an independent agent, not the authoring agent, to clone/fetch the exact VICT and Tori candidates into fresh environments and reproduce the relevant build/pack/install/test path without the author's worktree, prepatched node_modules or unpublished local source. The verifier records exact commands, package hashes, source SHAs, toolchain, observed output, failed/held tests and scope. Re-run cumulative behavior, not just the latest incremental change. Synthetic and actual provider evidence must be clearly labeled; use fictional data and authorized credentials only. The ordinary product browser path is the acceptance surface.

| Gate | Required verification on the exact consolidated candidate |
| --- | --- |
| R0-G01 Source completeness | Every consumed VICT artifact maps to the same accessible maintained source tree, complete dependency lock and build receipt; local patches are reconciled. Third-party artifact provenance is explicit. Ledger has no unresolved required KEEP row. |
| R0-G02 Framework | Clean builds, typecheck, relevant full/regression suites, public/private package membership and clean installed consumer; backward compatibility, native authoring/Foundry and accepted consumer scope. |
| R0-G03 Conversation and providers | Login/owner settings, provider catalog and supported auth, model/mode changes, agent instruction/edit/manage, chat management, edit/version navigation, ordered Thinking/activity/tools/answer, persistence and restart, cancellation, interrupted-reply recovery, two independent runs. Use actual installed native paths. |
| R0-G04 Reasoning and skills | Native JIT eligibility/load/ref access, irrelevant turn and stale/disabled skill refusal; Thinking on supported exact routes with tools/skills, correct ordering, private authorized retention and no leakage into public replay/logs or next provider request. Prove unsupported routes remain honest, Stop and scope independent. Retain existing accepted policy, not a guessed universal behavior. |
| R0-G05 Extensions and workspace | Stage 02 multiple workflows and schedules, real tick/receipt, enable/disable, upgrade/removal, protected approval and duplicate refusal; Stage 03 real installed UI extension, typed interaction, artifacts/Scene Review, preserved data after disable/re-enable, stale action refusal, restart. External skill-based authoring builds a small test extension using current documented native contracts, with install and remove through ordinary lifecycle, no internal Builder. |
| R0-G06 Limits and data integrity | Long full input, output/history and artifact handling as applicable; justified configurable bounds, native until-completion-or-cancel, correct cancellation/retry/approval fences, no lost accepted content or duplicate effects. |
| R0-G07 Host, UI and failure recovery | Fresh Windows/MyTingkap and supported Linux launch, desktop/narrow browser and keyboard checks, guarded storage and deletion/compaction tests on disposable data, provider failure/reconnect/reopen, compatible backup/restore or safe rollback of the candidate. Compare baseline and candidate; report pre-existing held Windows regressions and partial App Map coverage explicitly. No App Map redesign or production claim. |
| R0-G08 Release coherence | Independent source/pack/installed app comparison; exact coordinated package receipt, one active Tori lock, no hidden local modifications; owner sees ordinary app, retained/retired list, risks and proposed release procedure. |

For real-provider paths that define accepted use, qualify the integrated executable through normal settings/chat with the relevant permitted providers/models; prior live results or intercepted fixtures alone cannot certify a changed live path. If credentials, host access, original source, provider entitlement, full regression or required parity proof are unavailable, mark the affected gate HELD and explain the practical impact. Never close by reporting an aggregate pass count, relabeling a synthetic test, or silently relaxing a prior accepted requirement. Nonblocking observations must be specific and documented; any scope waiver requires an explicit owner decision.

Submit one coordinated review with exact VICT candidate/PR and Tori candidate/PR links, package receipt and ledger, independent verdict, owner walkthrough and rollback plan. Do not publish or deploy. After owner approval, merge VICT first (ensure the merged tree produces the same qualified package set or requalify the changed result), then ensure Tori pins that exact merged VICT source/package identity and merge the verified Tori candidate. Use guarded normal merges or fast-forwards; no rewriting main history. If either main advances, reconcile and rerun affected proofs. Verify remote main heads and the lock/receipt after merge. Mark earlier branches/PRs retained, superseded, recovered or experimental with links to replacement commits; do not auto-delete or force-close outstanding work.

**R0 closure definition:** Both mains are coherent and reproducible; the standard Tori product is working; no required source or behavior is held; all dispositions and evidence are recorded; the independent reviewer and owner have accepted the actual candidate. Main merge is not owner-workspace activation, npm publication or deployment.

## 4. Permanent engineering governance after R0

- **Upstream first:** Changes to VICT contracts/runtime/renderer/Foundry are maintained as real source and tests in VICT. Tori consumes the exact upstream candidate while testing. Never close a product stage with a framework fix living only in a local worktree, node_modules or distribution overlay.
- **Source before packages:** Each consumed artifact has exact accessible source and build/retrieval provenance. Different bytes never masquerade as the same released identity. One coordinated VICT source baseline per cumulative Tori candidate; preserved historical archives are not the active dependency chain.
- **One integration lead:** Parallel agents use scoped branches with an explicit baseline, dependency and handoff. Only the lead owns cumulative assembly. Resolve interdependent upstream PRs against the chosen baseline; no unrecorded patch trains.
- **Cumulative proof:** A passing slice is not a passing app. Before stage closure, prove the exact integrated source and installed package set, all affected previous acceptance behavior, normal browser experience and independent verification. Keep live/fixture/held evidence separate.
- **Closure before progression:** Reconcile upstream and product source, package pins, tests, documentation, Foundry and the extension-builder skill before opening the next feature stage. Owner approval, source merge, package release, owner activation and deployment are distinct actions.
- **Maintainable extensibility:** External agents develop extensions through the native VICT path and Tori extension-builder skill. Tori owns configuration and governed extension lifecycle, not a second framework or self-modifying Builder. New product features require their own scope and acceptance.
- **No arbitrary limits or silent loss:** D11 and existing access/cancellation/retention controls remain cross-stage gates. Preserve accepted data and historic evidence.

## 5. Evidence and handoff layout

Use `docs/evidence/R0/` for actual stage evidence. Start at the [closure and post-merge review](../evidence/R0/closure.md) and [active framework intake](../evidence/R0/framework-intake.md). The lead maintains:

| Record | Required contents |
| --- | --- |
| inventory and disposition ledger | Exact refs, local recovery status, archives/hashes, behavioral deltas, disposition, source/test links and remaining gaps |
| recovery and integration report | Ordered upstream changes, overlaps, reconstruction provenance, reviewer decisions, superseded PR/branch mapping |
| coordinated framework release receipt | Exact VICT commit/tree, package inventory, source/build provenance, toolchain, locks, hashes, supported lanes and compatibility checks |
| Tori integration and test matrix | Exact product commit, dependency receipt, retained/retired behavior, native app/browser/host evidence, fixture/live distinctions, D11 and Foundry results |
| independent verification and closure | Fresh consumer reproduction, owner-facing walkthrough, residual observations, verdict, merge receipts and rollback/recovery references |

Keep credentials, private reasoning payloads, owner records and machine-specific secrets out of this public Git repository. Redact sanitized test evidence. Update STATE.md and stage closure with the exact commits and authority; link every relevant upstream PR and its final disposition. The architecture/decision register retains the earlier design and superseding owner direction.

## 6. Roadmap after consolidation

Stages 00–03 are preserved. The original internal self-evolution Stage 04 is experimental/deferred, not an outstanding standard-product acceptance obligation. The original Q01–Q21 extensibility matrix remains a valuable architectural reference, not a requirement to ship every speculative feature before daily use.

The proposed follow-on roadmap, to be separately specified and approved after R0, is:

| Stage | Proposed purpose |
| --- | --- |
| Revised 04 · Standard AI capability foundation | 04A stabilization and external extension handoff (reuse R0 evidence); 04B centralized tools and eligible JIT discovery; 04C centralized standard Skills with native JIT; 04D centralized MCP; 04E workspace/files and multimodal input; 04F context/memory; 04G provider completeness. Start with a version-exact Mastra–VICT exposure matrix, reuse native mechanisms before developing new ones. |
| Revised 05 · Everyday AI product capabilities | Compose foundations into projects, research and citations, artifact workflows, document/data analysis, background work and other prioritized daily experiences; qualify optional voice and remaining scenarios by explicit scope. |
| Revised 06 · Product maturity | Reliable daily-use private app, installation, performance, security, usability, backup/recovery, upgrade and release qualification. |

Do not implement these new capabilities during R0. The intended division is Mastra provides intelligence machinery, VICT exposes/governs it, Tori provides the owner-facing experience. Future work uses the new clean foundation, not the archived experimental branch.

## 7. First handoff to the agent (historical)

The following was the initial instruction before R0 integration. Follow [STATE.md](../../STATE.md) for the focused current correction.

Read STATE.md, AGENTS.md, this specification, the exact source references above, package recovery evidence and the Foundry stage gate. Recheck repository and local state. Stop new feature work and preserve the running app and all evidence. Begin with R01 read-only reconciliation and return a concrete inventory, proposed dispositions, missing-source recovery options, integration order, verification and rollback plan, and any owner decisions. **Do not start merging or reconstructing code until that plan is reviewed.** The goal is to recover the valuable work already built, not build another system around the mess.
