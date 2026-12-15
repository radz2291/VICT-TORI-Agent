# Working on Tori

**Current Git handoff (15 December 2026 MYT): Stage 04 is on hold.** Start with the [source pickup and method](docs/stages/04-source-pickup.md) and [five blockers](docs/stages/04-blocker-handoff.md). The dated entries below are history, not authorization to begin work.

1. Read [STATE.md](STATE.md), the active stage record it links to and [the master specification](docs/architecture/MASTER-SPEC.md). Verify the checkout, remote, scope and exact upstream VICT source and package pins before making changes.
2. Reconstruct the latest decision and evidence from this repository. Follow current owner instructions and record decisions that change product scope, authority or acceptance. Use [DECISIONS.md](docs/architecture/DECISIONS.md) for architectural changes.
3. Own the authorized stage through implementation, evidence, correction and handoff. Give the owner a working way to inspect the result. Stop at that stage's review boundary.

During R0, use the exact active package receipt in vendor/r0/manifest.json. Keep older archives as historical evidence. The ordinary app must not expose the archived internal Builder or its routes, actions, permissions, or automatic skill guidance. External authoring remains supported through Foundry and the Tori extension-builder skill.

Before writing feature code, record the [Foundry stage brief and first native proof](docs/architecture/FOUNDRY-STAGE-GATE.md). The same gate governs future stages and revisions, with independent verification before closure.

## R0 foundation and permanent recovery governance

- Read [R0 — Foundation Consolidation](docs/stages/R0-foundation-consolidation.md) before any new feature or upstream integration work. Preserve Stages 00–03 and experimental Stage 04 evidence. R01 was the historical first recovery task. Follow the latest R0 disposition in STATE.md and do not restart completed recovery work. The in-app self-development Builder is deferred from the standard product. External extension development still uses the repo-local Tori skill and VICT Foundry.
- Follow the R0 source-before-packages, upstream-first, one coordinated release, cumulative verification and closure-before-progression rules. No permanent Tori-side VICT dist patches, missing-source package pins, blind merges, force pushes or stage advancement with an unresolved required upstream dependency. Do not change the owner workspace or deploy from this recovery plan.

## Revised Stage 04 · standard agent capabilities (specification for review)

- Read [Stage 04 — Standard Agent Capability Foundation](docs/stages/04-standard-agent-foundation.md). Once the current R0 handoff and implementation authority are confirmed, begin with 04A's exact installed Mastra–VICT exposure matrix and Foundry brief. Do not restart R0 or work on the archived internal Builder. All new model-callable tools, including native/skill/MCP/Workspace/memory helpers, must participate in one centrally governed catalog and the same VICT admission path.
- Extend the maintained [Tori-alpha profile](https://github.com/radz2291/vict-02/tree/69fe05b84f03ceeb038df54e47dc30ebb43ecee2/profiles/tori-alpha) and coordinated package release path; preserve stable VICT root separation. Native public APIs before custom machinery. Do not promote latest upstream docs to installed proof, patch distributions or add a competing runtime. Follow the package and cumulative gates in the Stage 04 spec. This specification is not implementation, merge or activation authority.

- Apply the Stage 04 readiness checks per capability. Complete provider corrections and dependency checks in 04A. Prove Scene Review per-agent control in 04B1. Skills can then proceed independently of 04B2 tool discovery. Verify missing framework bindings upstream and consume coordinated packages before claiming ordinary support.

## Architecture rules

- Build this fresh application in `radz2291/VICT-TORI-Agent`. The retired TORI platform carries no implementation, data or compatibility obligations. Its comparisons in the retained audit are historical.
- Reuse Mastra for agent execution, model routing and supported workspace or agent primitives. Use VICT for native declarations, governed actions, run and approval authority, release selection and source-backed inspection.
- Keep workspace, identity, owner settings and product assembly in Tori. Keep extension-specific work behind declared contracts. Conversation is the first replaceable surface. A surface sends typed intents and reads authorized projections.
- Use the pinned VICT Foundry paths to author, inspect, test and evolve the app. Demonstrate stock VICT composition before adding a specialist component. Keep the application declaration readable and use typed adapters at supported boundaries.
- Make necessary framework changes in [VICT](https://github.com/radz2291/vict-02). Record the exact VICT source commit, package names and versions, archive integrity, tool pins and installed Tori proof in stage evidence. Route missing authority or composition behavior through those upstream contracts.
- Preserve actor and workspace isolation, exact run bindings and owner control. External development agents can prepare reviewed source/package candidates; standard Tori does not author its own executable code. Activation requires the separately authorized VICT decision for the exact release and selection occurrence.
- Avoid arbitrary hardcoded limits across Tori and its dependencies. Use VICT's `until-completion-or-cancel` policy for ordinary agent turns and make operational budgets explicit. Preserve accepted inputs, outputs, history and artifacts in full. Apply justified provider, infrastructure, security and owner limits at their actual boundary, using streaming, paging, chunking or visible refusal where applicable. [Limits and data integrity](docs/architecture/MASTER-SPEC.md#limits-and-data-integrity)

- Audit inherited and new bounds. Do not invent arbitrary caps or silently truncate content. Use VICT until-completion-or-cancel unless the owner chose an operational budget; preserve explicit security and infrastructure protections. See D11.

## Product experience

- Tori opens into the conversation, not the provider or runtime console. Keep conversation navigation quiet, preserve the draft when visiting Settings, and keep provider connections and persistent agent instructions in Settings. Put only useful public run state in the conversation; keep detailed activity available on demand. Do not advertise actions that the installed release cannot perform.
- Keep agent and model choices together in Chat options above the stock VICT composer footer. Reuse the stock model selector and put New chat above the conversation list. Do not advertise attachments or tools until implemented. In opt-in shared conversations it stays with that chat until explicitly changed or switched to the workspace default. The prior Stage 01 separate-chat lane retains its qualified one-message behavior. Credentials, workspace defaults and per-agent instructions stay in Settings.
- The owner chose [same-chat agent handoff](docs/architecture/SAME-CHAT-AGENT-HANDOFF.md): keep one visible transcript, switch the next responder, and edit instructions per agent. This is a pending Q03 product slice, not a Stage 01 UI shortcut.
- [Agent management](docs/architecture/AGENT-MANAGEMENT.md) extends the opt-in shared-chat candidate. Keep custom lifecycle, instruction content and historical labels in Tori; use installed VICT/Mastra to admit and execute exact, chat-only activations.
- Use VICT App Development UI discovery and test the rendered empty, blocked, running and populated journeys before declaring product quality. See the [Stage 01 workspace review](docs/evidence/01/workspace-ui-review.md).

- Use the approved Forest light visual theme across Tori. Keep its semantic values in `src/browser/forest.css`, reuse stock VICT controls, and compact desktop spacing without browser zoom, tiny reading text, or smaller touch hit areas. Reserve Fraunces for the page title, keep the rest of the interface in Manrope, and use JetBrains Mono only for code.

## Development and handoff

- For extension work, start with the repo-owned `tori-extension-builder` skill and the pinned VICT Foundry instructions. If the skill is not yet implemented, land it before starting a new extension. Keep the Tori skill current in the same change as affected extension contracts, pins, examples, or workflows. See the [skill contract](docs/architecture/MASTER-SPEC.md#tori-owned-extension-builder-skill).
- Work on scoped branches. Reconcile any concurrent changes at the recorded base. Carry forward previous evidence and disclose a new gap with its practical consequence.
- Test through the ordinary user or integration entry point on the exact installed candidate. Keep fixture, live, observed and unproven results distinct. A separate reviewer validates critical authority and recovery behavior against the proposed source revision.
- From Stage 01, apply the shared limits acceptance gate on every stage. Audit the actual Tori, VICT and Mastra paths. Record where each effective limit comes from, why it exists and what happens at it. Exercise large valid inputs and outputs, justified refusals and full recovery where the stage handles those boundaries. Treat an unexplained cap or silent data loss as a failed criterion.
- Store sanitized evidence in `docs/evidence/<stage>/`. Give commands, exact inputs and versions, the outcomes that support each claim, denied or failed cases and any limits. Keep credentials, private messages, production records and machine-specific paths out of Git.
- For each gate, leave the stage criteria and closure record in `docs/stages/`, update `STATE.md` with verdict, evidence and next authorized work, and link the candidate and verification commits. Use a stage record for detailed acceptance and state for its current status.
- Commit and submit the authorized candidate for review. Merge, publication, deployment and the next stage follow the project's recorded authority. Preserve the review gate if a required proof or owner decision remains open.
