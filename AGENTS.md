# Working on Tori

1. Read [STATE.md](STATE.md), the active stage record it links to and [the master specification](docs/architecture/MASTER-SPEC.md). Verify the checkout, remote, scope and exact upstream VICT source and package pins before making changes.
2. Reconstruct the latest decision and evidence from this repository. Follow current owner instructions and record decisions that change product scope, authority or acceptance. Use [DECISIONS.md](docs/architecture/DECISIONS.md) for architectural changes.
3. Own the authorized stage through implementation, evidence, correction and handoff. Give the owner a working way to inspect the result. Stop at that stage's review boundary.

Use the exact active package receipt in [`vendor/r0/manifest.json`](vendor/r0/manifest.json). Keep older archives as historical evidence. The ordinary app must not expose the archived internal Builder or its routes, actions, permissions, or automatic skill guidance. External authoring remains supported through Foundry and the Tori extension-builder skill.

Before writing feature code, record the [Foundry stage brief and first native proof](docs/architecture/FOUNDRY-STAGE-GATE.md). The same gate governs future stages and revisions, with independent verification before closure.

## Current direction · R0 post-merge correction

- The R0 source baselines were integrated in order: [VICT `69fe05b`](https://github.com/radz2291/vict-02/commit/69fe05b84f03ceeb038df54e47dc30ebb43ecee2), then [Tori `1fe2086`](https://github.com/radz2291/VICT-TORI-Agent/commit/1fe2086ebd1426fd89f1648661b2c0244b06958d). Keep both merges. Read [the R0 closure evidence](docs/evidence/R0/closure.md) for the installed pin, exact qualification and distinction between source integration and final parity sign-off.
- The post-merge correction is limited to Stage 02 Daily Brief authorization, its UTC window, exact GLM chat eligibility, and the Scheduled Job Check and maintainer handoff. Installed controlled-provider proofs are recorded; do not claim live parity until the corrected Daily Brief is exercised against live providers in an authorized isolated workspace. Do not restart R01 or start revised Stage 04–06. The original in-app Builder remains experimental and out of the standard app; external extensions still use the repo-local Tori skill and pinned VICT Foundry.
- Keep the [R0 engineering rules](docs/stages/R0-foundation-consolidation.md#4-permanent-engineering-governance-after-r0). Do not bypass a provider authorization check, turn a simulated provider result into a live result, change the owner workspace, or treat a source merge as deployment or package publication.

## Architecture rules

- Build this fresh application in `radz2291/VICT-TORI-Agent`. The retired TORI platform carries no implementation, data or compatibility obligations. Its comparisons in the retained audit are historical.
- Reuse Mastra for agent execution, model routing and supported workspace or agent primitives. Use VICT for native declarations, governed actions, run and approval authority, release selection and source-backed inspection.
- Keep workspace, identity, owner settings and product assembly in Tori. Keep extension-specific work behind declared contracts. Conversation is the first replaceable surface. A surface sends typed intents and reads authorized projections.
- Use the pinned VICT Foundry paths to author, inspect, test and evolve the app. Demonstrate stock VICT composition before adding a specialist component. Keep the application declaration readable and use typed adapters at supported boundaries.
- Make necessary framework changes in [VICT](https://github.com/radz2291/vict-02). Record the exact VICT source commit, package names and versions, archive integrity, tool pins and installed Tori proof in stage evidence. Route missing authority or composition behavior through those upstream contracts.
- Preserve actor and workspace isolation, exact run bindings and owner control. A builder can prepare a candidate. Activation requires the separately authorized VICT decision for the exact release and selection occurrence.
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
