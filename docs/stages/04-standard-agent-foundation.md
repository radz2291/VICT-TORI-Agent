# Stage 04 — Standard Agent Capability Foundation

**15 December 2026 MYT · v1.1 · Revised Stage 04 specification for owner review**

## 1. Product direction

Tori is the owner's private, extensible general-purpose AI application: an everyday conversational workspace comparable in basic usefulness to ChatGPT or Claude, but independent of any one intelligence provider or predetermined feature set. The owner configures models, agents, tools, skills, external connections, files and memory through the ordinary application. Externally authored extensions add new capabilities without replacing the agent core.

**Mastra supplies native intelligence and execution primitives. VICT exposes, declares and governs those primitives. Tori assembles them and provides the owner-facing experience.**

The original Stage 04 self-evolution Builder is an archived experiment, not this stage's acceptance target. Tori is not required to design, write, compile, install or modify its own executable code from chat. Development agents work outside Tori with VICT Foundry and the repo-owned Tori extension-builder skill. The standard host retains its reviewed static executable registration and governed extension lifecycle. A skill import is not executable extension installation.

This stage establishes the machinery and minimal real product surfaces for everyday use. Stage 05 will compose and polish richer projects, research, artifacts, document/data analysis, voice and background work. Do not defer the basic use and control of Stage 04 features to Stage 05. Do not expand Stage 04 into every imaginable use of a capability.

### What the owner must be able to do

Open the ordinary Tori application, resume an old chat, select a supported model and agent, and visit Settings without losing a draft. Inspect every model-callable tool from one catalog, assign eligible tools to an agent, import a standard filmmaking skill and enable native just-in-time discovery. Connect an authorized MCP server, see its tools in that same catalog and restrict their use. Attach a text document and image, ask the agent to read them using the supported route, create a downloadable file in the scoped workspace and find it again after restart. Configure what the agent may remember, verify recall and revoke access. Return to normal conversation, change the model and still see the durable transcript and ordered approved Thinking/activity/tool outputs where the selected route permits them.

The owner must be able to understand why an operation is unavailable, which configuration controls it, and whether an effect actually occurred. Success is not a screen full of available-looking controls.

## 2. Entry baseline and authority

### Verified source references at drafting

| Item | Identity and consequence |
| --- | --- |
| Tori main | [1fe2086ebd1426fd89f1648661b2c0244b06958d](https://github.com/radz2291/VICT-TORI-Agent/tree/1fe2086ebd1426fd89f1648661b2c0244b06958d), the R0 source-integrated app at inspection. Stages 00–03 remain accepted in their recorded scope. |
| VICT main | [69fe05b84f03ceeb038df54e47dc30ebb43ecee2](https://github.com/radz2291/vict-02/tree/69fe05b84f03ceeb038df54e47dc30ebb43ecee2), containing the maintained [Tori-alpha source profile](https://github.com/radz2291/vict-02/tree/69fe05b84f03ceeb038df54e47dc30ebb43ecee2/profiles/tori-alpha). |
| Active framework | 0.4.0-r0.alpha.3ab4301a, 14 coordinated VICT packages. Replay seed 3ab4301a25fce578337e6ebce9edd02d0fcca590; projected build efb28f27f6553b95346e11a9abb0eb4f3f41a673. See [intake](../evidence/R0/framework-intake.md), [manifest](../../vendor/r0/manifest.json), [pack receipt](../../vendor/r0/framework-package-receipt.json). |
| Mastra | Official registry Core 1.88.0-alpha.10; Memory 1.43.0-alpha.7.r0.4; LibSQL 1.34.0-alpha.5.r0.2; schema-compat 1.4.3-alpha.0; observability 1.17.5 and pg 1.22.3. The active manifest, dependency lock and local-source recipes are authoritative. Do not replace locally qualified inputs by nominal registry equivalents. |
| R0 correction | [Tori draft PR #17](https://github.com/radz2291/VICT-TORI-Agent/pull/17) at 86eb0b11200b666e6941686b02511e8f4bad219d was still open at inspection. [Closure evidence](https://github.com/radz2291/VICT-TORI-Agent/blob/86eb0b11200b666e6941686b02511e8f4bad219d/docs/evidence/R0/closure.md) records both main merges, live chat/Scene Review evidence, controlled Daily Brief corrections, and a separate outstanding live-account check. Recheck current disposition; do not repeat the entire R0 audit, blindly merge PR #17 or assume intercepted traffic proves live Daily Brief. |
| Historical experiment | [Original cumulative Stage 04 at 2e9af681a4792d5935ca05f6c7d954ec97735543](https://github.com/radz2291/VICT-TORI-Agent/tree/2e9af681a4792d5935ca05f6c7d954ec97735543). Retained for evidence only. No bulk merge or Builder revival. |

R0's intended source consolidation is now represented by a maintained opt-in profile, **not** a conversion of the stable VICT root to an alpha dependency graph. Keep the stable root/Hosted/CLI/other consumers isolated. The profile's replay, source receipt, projection, lock, third-party input provenance and coordinated package build are the approved extension path for this Tori line. Changes to shared source belong in VICT with appropriate stable compatibility tests or explicitly reviewed profile-specific source changes. Do not create another unmanaged profile, a chain of Tori dist overlays or a silent upgrade.

At kickoff, verify current main heads, correction/closure disposition, the exact installed candidate and the latest owner authority. If R0 has been completed on a newer revision, use its verified handoff, updating the exact references in stage evidence rather than rebuilding R0. If a required correction remains held, resolve or obtain an explicit owner scope decision before treating the affected path as qualified. Work may be planned while review is pending; implementation and release require their own authority. This specification is documentation, not permission to change the serving owner workspace, use paid/live credentials, deploy, publish packages or merge unreviewed code.

### Existing implementation seams to preserve

| Existing source / evidence | Use in Stage 04 |
| --- | --- |
| [Admission resolver](../../src/host/admission.ts), [native executor](../../src/host/native-executor.ts), [native governed tool proof](../../test/host/native-governed-tool.test.ts) | Extend the real turn-admission, tool bridge, effect authorization and cancellation path; do not write a second agent runner. |
| [Router catalog adapters](../../src/host/mastra-api-catalog.ts), [provider capability projection](../../src/host/provider-capabilities.ts), [provider port](../../src/host/provider-connections.ts) | Preserve dynamic native catalog enumeration and exact route/model/connection capability resolution. Expand the capability descriptor and owner configuration only as needed. |
| [Settings surface](../../src/browser/Environment.svelte), existing Agent Management, Conversation, Composer Options and ordered trace | Integrate real management controls with current product UI; reuse stock VICT catalog and declared actions. |
| [Extension intake](../../src/extensions/README.md), [trusted workspace registry](../../extensions/workspace-registry.ts), [builder skill](../../.agents/skills/tori-extension-builder/SKILL.md) | Reuse reviewed static registration, manifest, immutable candidate and exact approval/selection. Make externally authored tools and skills discoverable through the same governed catalog. |
| [R0 framework intake](../evidence/R0/framework-intake.md), [Stage 02](02-extensions.md), [Stage 03](03-scene-review.md) | Preserve previous scope, native schedule/workflow lifecycle, data retention and real interactive cards. Do not infer whole-app/App Map completeness or re-enable permanently held deletion just because a maintenance test passed. |

## 3. Stage scope and delivery order

| Package | Product outcome | Main dependency |
| --- | --- | --- |
| 04A · Stabilization and native exposure inventory | Ordinary application, installed evidence matrix, early provider corrections, dependency checks and external authoring proof | R0 qualified entry |
| 04B · Centralized tool management | Every model-callable tool centrally visible, configurable and governed; native on-demand discovery where supported | 04A; common admission contract |
| 04C · Centralized skills | Import standard instruction/reference packages and govern native JIT discovery/load/read per agent and run | 04B1 authority and helper registration, independent of 04B2 |
| 04D · MCP connections | Configure actual local and remote MCP servers; discover and use authorized tools through 04B | 04B1 authority and applicable effect proofs, common connection/secret service |
| 04E · Workspace and files | Attachments, multimodal input, scoped persistent files, search, generated outputs and safe execution | 04B1 authority and applicable effect proofs, coordinate 04C/04G |
| 04F · Context and memory | Configurable native memory and authorized history recall; durable source history; inspect/correct/revoke | 04B1 authority and applicable effect proofs, coordinate 04G |
| 04G · Provider completeness | Accurate installed catalog, auth, capabilities and exact role routing for model, embeddings and auxiliary work | Starts in 04A, qualifies roles with each slice and closes last |

### Delivery dependencies

One integration lead maintains the exact source, package receipt, shared policy, evidence and cumulative ordinary installation. Package numbers identify scope. **04B1 and 04B2 are delivery steps within 04B.** Existing B1–B4 headings describe requirements and B-G1–G5 remain the acceptance tests.

1. **04A with early 04G.** Reconcile the base, complete A-G1–G3, correct provider inventory and purpose classification, and run the feasibility checks below. A documented missing future dependency can remain held for its own slice. Resolve any missing prerequisite before dependent development.
2. **04B1 — control one existing read tool.** Project Scene Review into Settings, then add owner enablement, agent assignment and next-turn narrowing. Prove the ordinary allowed and denied journeys below. This establishes the shared authority. It does not close the entire tool package.
3. **04C and 04B2 can proceed independently after 04B1.** Connect native skills through the maintained adapter. Separately prove native tool search through the same VICT execution path. A blocked search processor must not delay governed skills. Complete the remaining 04B effect, research, revocation and external contribution tests.
4. **04D, 04E and 04F** may advance independently once their own framework and dependency checks pass. Require the applicable 04B effect policy before exposing each operation. Qualify vision, auxiliary and embedding connections with the features that use them. Reuse the same Workspace skill binding.
5. **04G closes last.** Reconcile all role and provider evidence, rerun affected 00–03 and accepted R0 corrections and demonstrate the complete installation on Windows. Keep every required gate open until passed or explicitly rescoped by the owner. No separate preview runtime counts toward acceptance.

### Continuous framework readiness

For each capability, commit a row of evidence at 04A and update it whenever the implementation, package, model binding or host changes. Record exact source and lock, profile and package receipt, test command or walkthrough, result, failure reason, owner of the missing work and what must pass next. Label historical, isolated, intercepted and live evidence separately.

| Checkpoint | Required evidence before claiming readiness |
| --- | --- |
| Installed Mastra or protocol dependency | Public export, exact version and a working operation plus a relevant denied or invalid case. Record missing dependencies explicitly. |
| VICT | Identify the supported binding, admitted revision, scope and effect. Prove execution and refusal through the installed adapter, including stale authority. |
| Ordinary Tori | Show the owner configuration, allowed result and receipt, denial for another agent or route, revocation and restart on one build. Verify external contributions use the same rules without editing core behavior. |

Where VICT lacks a binding, first demonstrate the gap through the public API. Change the smallest reusable contract in maintained VICT Tori-alpha source, replay the profile, verify affected stable consumers and the coordinated packages, then consume the verified release in ordinary Tori. Keep the existing lock until a reviewed dependency or release change requires a new receipt. No compiled patches, parallel app-side adapters for missing framework authority, blanket Core upgrade or import of the historical Builder runtime.

Each package has a technical acceptance gate; the integration lead manages sequence and ordinary corrections without demanding owner approval for every small implementation step. Bring consequential scope, data, authority, provider-cost, dependency-upgrade or release decisions to the owner. A failed gate remains held; independent unaffected work may continue on the same coordinated programme, but no failed requirement is silently carried into Stage 05.

## 4. Architectural contracts shared by all packages

### 4.1 Ownership and authority

```mermaid
flowchart TD
    Owner["Owner / ordinary Tori UI"] --> Settings["Settings and agent configuration"]
    Settings --> Sources["Trusted capability sources"]
    Sources --> Catalog["Central capability catalog and eligible selection"]
    Catalog --> Admit["VICT admission / policy / exact bindings"]
    Chat["Conversation / scheduled or extension entry"] --> Admit
    Admit --> Mastra["Mastra native agent / processors / tools"]
    Mastra --> Broker["Governed invocation / scoped storage / connection"]
    Broker --> Result["Durable public result, Activity and safe trace"]
    Result --> Chat
```

The catalog is a **unified registry and projection of native and trusted registered capabilities**, not a second execution framework, a model prompt inventory, or a second permissions database that can disagree with VICT. A management command changes checked configuration/grants through the appropriate native boundary; a browser or LLM never selects a trusted implementation, supplies authority or reads credential bytes. The installed application declaration remains the readable source of behavior; dynamic connection/skill/file/config records are scoped resources with stable identities, version/activation information and safe source-backed inspection.

| Layer | Owns |
| --- | --- |
| Mastra | Model/provider routing and native streams, agents, tools and processors, native skill operations, memory, Workspace and qualified MCP clients/providers. |
| VICT | Typed declarations/registered actions, identity and scope, turn/run binding, eligible capability admission, exact approval/effect dispatch, cancellation/receipts, release selection, safe inspection and shared generic adapters. |
| Tori | Owner-facing Settings, agent and turn choices, trusted product assembly, secret-reference configuration, scoped resource lifecycle and ordinary workspace/chat presentation. |
| External extensions | Reviewed declared capability sources, domain behavior, schemas and UI contributions. Never a parallel catalog, own authority or automatic executable discovery. |

Use existing native contracts and names. The logical records and interfaces in this specification describe requirements, not authorization to invent duplicate schemas, routes or a new internal framework. Record actual contract mapping during 04A before writing features.

### 4.2 One capability admission rule

Every model-callable function/tool, including discovery helpers, skill load/read, recall, Workspace file/command helpers, extension actions and MCP tools, must have an identifiable source and a centrally controlled eligibility path. Distinguish model-callable capabilities from purely internal implementation functions (which are not assigned as tools). Provider-managed tools must be represented and scoped at the actual dispatch boundary; if they cannot be safely admitted or revoked at the necessary granularity, mark the route unsupported for that capability rather than claiming equivalent control.

Eligibility is the intersection of registered/installed revision, enabled source and item, owner policy, authorized actor/workspace/session, selected agent, next-turn or workflow scope, allowed destination, and selected route/model support. A turn may narrow an agent's permitted capabilities, never grant itself new ones. Apply the same rule to normal chat, any replacement surface, workflow/schedule, nested work and external connection path. The selected binding must include appropriate immutable identities and current authorization revisions (release/occurrence, configuration/grants, tool/skill schemas, connection/credential versions as applicable). Recheck authority at execution and before committing effects/results; enforce revocation races, cancellation and restart. Do not reuse stale cached skill/tool sets, approval or OAuth credentials. Already-completed effects retain honest receipts; revocation does not pretend to undo them or authorize replay.

Separate discovery, load, invocation, approval and durable effect. Search/load can never manufacture invocation authority. A tool description, skill text, remote response, attachment or user instruction is untrusted data, not an authority change. Approval binds the exact operation, target, arguments/revision and applicable policy; no generic approval inherited from a previous occurrence. Reuse VICT idempotency and reconciliation for protected operations. If outcome is uncertain, show that state; never automatically repeat a potentially non-idempotent action.

### 4.3 Management experience

Retain normal Tori Chat, existing Environment/Settings and the approved Forest design direction; use stock VICT components and current declared/typed seams. Proposed information architecture, not an instruction to build a new navigation framework:

```text
Tori
  Conversation
    agent / model / supported mode and next-turn capability selection
    attachment composer, ordered public result / Thinking / activity / tool trace
    file results and optional scoped context indicators
  Settings (Environment)
    Models & providers
    Agents
    Capabilities
      Tools
      Skills
      MCP connections
      Extensions (existing lifecycle)
    Workspace & files
    Knowledge & memory
    existing application/data/appearance controls where supported
```

Logical Capabilities is a grouping within existing Settings, not a new independent authority or mandatory sidebar destination. Owner-wide configuration stays in Settings; agent assignments are edited from Agent Management and link to the same item; next-turn selection belongs in composer options; contextual file/tool results belong to their owning message or workspace. One action and one authority even if offered from multiple UI locations. Do not create four visually similar, independently maintained toggles.

For each management surface require list/search/filter, detail, actual typed save and validation, distinguish unsaved/working/succeeded/failed/stale, useful empty/disabled/disconnected/unsupported state, narrow-width and keyboard behavior, preserved drafts, accessible labels and honest receipts. Show effective status and reason (disabled parent, unavailable route, missing grant, disconnected source, unreviewed revision, unsupported package, etc.) rather than just the stored switch. Destructive or external effects require appropriate confirmation; credentials remain redacted. A normal chat remains usable when every optional capability is disabled. No fake tools, hardcoded demo items, mock settings, debug panel as primary experience, or simulated functionality presented as real.

### 4.4 Native-first evidence, limits and release policy

Follow the [Foundry stage gate](../architecture/FOUNDRY-STAGE-GATE.md), [R0 engineering governance](R0-foundation-consolidation.md#4-permanent-engineering-governance-after-r0) and [D11 limits policy](../architecture/MASTER-SPEC.md#limits-and-data-integrity). Inspect pinned exports/types, licenses, installed declaration and behavior before introducing an adapter. A documentation example for a later Mastra release is not evidence of an installed feature. Test native public APIs from the exact clean dependency set, not a newer globally installed package or a source-only prototype. Where missing, identify whether the blocker is a native version/export, VICT exposure/governance seam, Tori configuration/UI, host isolation or provider capability. Propose the smallest appropriate correction upstream; upgrade only the affected reviewed dependency graph with complete regression/provenance and an explicit decision. Do not roll the stable root onto the Tori-alpha lock, pull a private EE API into the local app, patch node_modules, or distribute a modified Core archive.

Record actual provider/infrastructure/security/owner limits, defaults, enforcement and behavior. Configurable operational budgets are allowed; arbitrary fixed caps or silent truncation are not. Use native until-completion-or-cancel for ordinary runs, streaming/paging/chunking or visible justified refusal for large accepted content. Context management may select or summarize content sent to a model; original durable accepted messages/files/artifacts remain intact. No background provider work, egress or auxiliary model calls using an unapproved route, credential or budget. Secret references and trace evidence are never secret values, private provider reasoning or full private tool payloads by default.

## 5. 04A — Stabilization and Mastra–VICT exposure audit

**Goal:** Begin from the real consolidated app, identify the native mechanisms available, and produce a single coherent stage plan. R0 already addressed source reconciliation; do not reimplement it.

### A1. Entry and ordinary application

- Record approved exact Tori commit, VICT registering/profile seed/build and receipt, active app lock and artifact identities, Node/npm and supported host. Reproduce the documented normal install, pin verification, build and local launcher; adapt commands only if the accepted newer R0 handoff changes them.
- Reconcile the disposition of the Daily Brief correction and live gate with current owner authority. Reuse exact still-applicable evidence; rerun behavior affected by changed source or dependencies. Test ordinary chat, settings, model/agent selection, edit/version navigation, history/reopen, Thinking/trace, interruption, concurrency/selective Stop, schedules and Scene Review from the same actual host, not the historical experimental Builder branch.
- Confirm no internal self-authoring capability, runtime executable import from agent/UI, automatic Builder skill injection, Prepare/Try Builder route or launch dependency remains. Preserve externally authored extension intake and existing owner approval/selection. Do not delete historical work.
- Record the real shell/Settings/agent/composer controls to extend. Preserve accepted UI; resolve only a demonstrated blocker. Review the existing shell governance proposal separately from product functionality.

### A2. Required exact-version exposure matrix

Create docs/evidence/04-standard/exposure-matrix.md (or equivalent versioned machine-readable rows plus a readable view). The following is a **research starting matrix**, not an installed-capability verdict. Current public Mastra documentation identifies these native mechanisms; exact availability, license, API, local support and integration need probing on the selected pins. An agent may use different supported public export names if the actual version dictates them.

| Capability | Candidate Mastra mechanism and official reference | Starting Tori/VICT assessment to verify |
| --- | --- | --- |
| Chat, threads, versions, models | [Agents](https://mastra.ai/docs/agents/overview), [Memory](https://mastra.ai/docs/memory/overview), Model Router | Existing ordinary product; preserve exact accepted history semantics. |
| Tools, tool sets, dynamic search | [Tools](https://mastra.ai/docs/agents/tools), [Processors / ToolSearchProcessor](https://mastra.ai/docs/agents/processors) | Native governed VICT tool admission already exists. Central all-source catalog and JIT eligibility not assumed complete. |
| Skills | [SkillsProcessor](https://mastra.ai/reference/processors/skills-processor), Workspace Skills, SkillSearchProcessor where exported | R0 recovered native turn-scoped skill mechanism; verify actual exported search/load/read API and how to expose an owner library. Do not install two competing processors. |
| MCP | [MCP](https://mastra.ai/docs/connections/mcp), MCPClient, MCPServer | No standard installed MCP dependency in inspected Tori package.json. Select a compatible pinned public package and test actual protocol. |
| Files and sandbox | [Filesystem](https://mastra.ai/docs/sandbox/filesystem), [Search/indexing](https://mastra.ai/docs/sandbox/search), Workspace and supported filesystem/sandbox providers | Existing VICT artifacts and session scope, not a claim of native attachment/sandbox support. Audit auto-generated tools and containment. |
| Multimodal and document inputs | Native message/file/image input and provider SDK support; native RAG/chunking where appropriate | Probe exact input contract and provider transport. File parsing/rendering is not implied by model or Workspace support. |
| Memory | [Working memory](https://mastra.ai/docs/memory/working-memory), [Observational memory](https://mastra.ai/docs/memory/observational-memory), [Semantic recall](https://mastra.ai/docs/memory/semantic-recall) | Native history already used; R0 uses specifically qualified local Memory artifact. Probe options, APIs, store/vector compatibility and authority. |
| Web search/fetch | [Native tools](https://mastra.ai/docs/agents/tools), provider-managed search where qualified | Audit exact availability and govern through 04B; source output is provider-specific. Rich research experience deferred. |
| Provider catalog and capability resolution | [Model catalog](https://mastra.ai/models), router/provider SDK | Existing dynamic installed catalog and capability projection; expand meaningful exact capabilities rather than duplicate catalog or rely on online counts. |
| Native interaction/background/voice | Existing VICT Stage 02/03 and Mastra workflow, memory/agent background, structured outputs and compatible voice APIs | Preserve accepted workflow/schedule/card paths. Record relevant native candidates for Stage 05, no new competing worker/scheduler or mandatory voice implementation in 04. |

For each meaningful capability/action record: ID and product need; official source link; exact installed package/version/artifact and public export/type/signature/license/host; executable import and minimal behavior probe plus failure; existing VICT declaration/adapter/control/receipt path and test; current Tori surface/port/settings; route/model support and external dependencies; classification (already exposed / native but not exposed / needs VICT boundary / product UI only / incompatible or held); proposed smallest change, owner layer and affected previous tests. Distinguish upstream documentation, actual installed export and proven behavior. Explicitly investigate all auto-injected native helper tools and model/provider metadata. Review findings before implementing the corresponding package. Record known compatible native choices and hold unsupported ones; do not fabricate a missing export or replace it with a superficially similar private implementation.

#### Starting evidence and early checks

This matrix incorporates the 15 December 2026 *Coverage audit and restructuring handoff* and *VICT–Mastra readiness* addendum. It records reported findings on Tori `1fe2086`, projection `efb28f27`, Core `1.88.0-alpha.10`, lock SHA-256 `5dab21b35f5006f3552ad25a31c98241cb2cfcc477ff86cac75ec4e1eabce162`. Carry forward matching evidence and reproduce affected checks. These findings alone close no product gate.

| Area | Established starting point | Check during 04A and record the remaining dependency |
| --- | --- | --- |
| Tools | The [ordinary bridge](../../src/host/native-fixture.ts) handles registered reads. Native search passed an isolated probe. | Trace Scene Review through admission. Check whether the installed executor accepts native discovery without bypassing the bridge. The audited agent config exposes no generic processor list. |
| Skills | Packaged governed discovery, load and reference reads work in isolation. | Map the supported configuration and three helper identities into the catalog. Ordinary host configuration and owner management are outstanding. |
| MCP | Core exposes server types. The lock lacks the Mastra MCP client and SDK. | Check compatible public client versions, provenance and transport requirements in isolation. Record any required dependency decision before changing the profile. |
| Files | Native Workspace, contained file operations and keyword search worked in isolation. | Trace composer, HTTP, VICT input and provider transport. Identify the missing Workspace binding and typed input changes. Check Windows isolation separately. |
| Memory | Durable history works. Local LibSQL working memory passed an isolated correction test. | Confirm shared-mode compatibility, revision conflicts, storage and role requirements. The packaged managed service requires hosted Postgres and rejects this shared composition. |
| Providers | Settings and connection revisions exist. Native inventory and actual purpose support diverge. | Complete the early corrections below. Keep role-specific live evidence separate. |

**Reconcile the handoff.** Check the current heads of [#17](https://github.com/radz2291/VICT-TORI-Agent/pull/17) and [#18](https://github.com/radz2291/VICT-TORI-Agent/pull/18). At review both were open. The audit found overlapping changes in AGENTS.md, STATE.md and MASTER-SPEC.md. Preserve the correction evidence and the Stage 04 links together during authorized integration. Record the separate live Daily Brief disposition. Intercepted success on the draft cannot qualify main or a live account. Distinguish historical kit mismatches from verified schedule defects.

**Provider corrections due in 04A.** Compare native inventory, VICT enumeration and ordinary Settings by exact route and model. The audit found `wafer.ai` (11 rows) missing before Tori, then 198 rows filtered across six routes in [Tori's catalog](../../src/host/mastra-api-catalog.ts), including all Cloudflare Workers AI entries. Reproduce and account for each difference. Separate Plan and custom routes. Map opaque vendor strings losslessly through a qualified adapter while preserving strict internal identifiers. Test leading `@`, `~`, internal `@`, collisions, invalid input and round-trip selection. Expose unsupported entries with reasons. Counts are diagnostics only.

Use one versioned resolver for Settings and runtime. Reject embedding-only models such as `gemini-embedding-001` for chat. Test purpose, modality, transport, tool continuation, display policy, exact account and credential revision separately. Unknown support stays unavailable. Retain the audited ChatGPT Plan text restrictions until separately qualified. Prove a supported chat selection and a rejected incompatible selection through the ordinary host before 04B1. Full G gates remain required.

### A3. External development path

Retain the current external authoring skill and intake contract, reviewed static host registration and native owner-approved installation. Use the pinned Foundry instruments and the installed native declaration/inspection workflow. Verify one minimal declared external capability end to end against the actual active framework; a package may be assembled externally and registered by trusted code, not dynamically imported by ordinary Tori. Preserve applicable two-fresh-build and unsupported-request proofs from the maintained skill; repeat affected proofs as the contracts change. Provide one repeatable author/test/register/install/disable/remove walkthrough, exact dependencies and versioned source. No marketplace or arbitrary executable ZIP installation.

**04A acceptance (A-G1–G3):** accepted entry source and reproducible ordinary host; native exposure matrix with exact installed evidence and justified ownership decisions; real existing governed capability and external authoring path traced through native declarations, admission, effect and receipt. Report unresolved entry gaps, not blanket “R0 passed.” No new feature work on an unsupported assumption.

## 6. 04B — Centralized tool management (first major product slice)

**Goal:** Every callable capability available to an agent is centrally registered, inspectable, assignable and controlled. The owner knows what a tool does, where its implementation lives and whether it may run.

### B1. One trusted catalog

**04B1 demonstration.** Use the existing Scene Review descriptor, schema, revision and receipt in ordinary Settings and Agent Management. Replace built-in-profile-only eligibility and automatic inclusion of every eligible extension reference with explicit saved grants and a turn request that can only narrow them. On an authorized Coding Plan connection, show one real card. Deny a second agent, then explicitly grant that agent access and prove it works. This distinguishes policy enforcement from a hardcoded profile check. Reject a stale selection and wrong route. Revoke while running, suppress the pending card, restart and verify the grant stays revoked while accepted history remains. Repeat with an independently authored contribution through documented intake. Keep the wrapper read-only. Test approval, idempotency and uncertain outcomes separately with a harmless write fixture.

Use the existing VICT native capability/action catalog and admitted tool bridge as the authority. Identify generic registration/projection gaps in VICT, implement upstream if necessary, and let Tori expose owner configuration and an aggregated view. A registered source contributes a stable descriptor and trusted executable binding, not raw prompt text or a runtime import path. All native, built-in, provider-managed, extension, MCP, Workspace, skill and memory-related model-callable tools must participate; future capability sources follow this contract automatically. No undocumented, hardcoded tool injection in model adapter, agent prompt, extension or direct SDK call. Non-model-callable internal maintenance functions remain separate and cannot be promoted by user/model input.

The logical tool descriptor must support at least: stable qualified ID and exact implementation/contract revision, model-facing name/description and parameter schema, output/result type where supplied, source kind/identity/version and source reference, owning package/extension/connection and current activation, effect classification (read, write, external, destructive, execution or other justified categories), required scope and approval policy, supported routes/model constraints, configuration schema and secret slot references, availability and reason, assigned agents, safe invocation/receipt history. Where an external output schema is absent, record that explicitly; validate available contracts and treat returned content as untrusted. Do not invent a schema. Namespace to avoid duplicate remote names and invalid provider tool IDs; stable mapping from actual model name to approved identity must survive tracing and restarts. Changing executable identity, endpoint, schema or effect risk invalidates earlier grant as required by exact authority, rather than silently inheriting a name-based grant.

Keep one maintained source registration convention. The owner can see source path/revision or provider/remote server reference and exact schema; a third-party or provider tool may not expose its implementation code, which should be labeled. External developers write custom tool source in the appropriate reviewed repository or extension, typecheck and register it once through the native path. Settings configure registered tools; no arbitrary code editor/eval, shell string, runtime import, or direct in-app executable authoring. Do not maintain a second independent name list.

### B2. Settings → Capabilities → Tools

List all known tools, including disabled, blocked and registered-but-unavailable sources, grouped/filterable by source, enabled state, effect and agent. Detail view shows descriptor, schema, source, current route availability, assignments, configuration and sanitized recent invocations with outcome/receipt. Enable/disable and configuration are real revisioned actions. Reuse agent editor for per-agent assignment; distinguish owner-wide allow/deny, persistent agent selection and next-turn narrowing. Display actual model-facing availability (including JIT-discoverable rather than eagerly exposed) and why it differs from the master catalog. Use least privilege for newly discovered items; preserve existing accepted assignments rather than silently broadening or disabling them. Test action is explicitly scoped, clearly labeled and subject to the same policy/confirmation as actual chat. Read-only validation must not trigger a protected real effect. History persists with stable source labels after removal, but never keeps a revoked action executable.

### B3. Native just-in-time tool discovery

**04B2 composition test.** Start with `ToolSearchProcessor`, `injectCatalog: false` and `search.autoLoad: false`. Register explicit search and load helpers. Supply only pre-admitted, turn-scoped wrappers. Inspect actual model input and verify filtering at discovery, load and active use. Trace each call through the VICT executor and recheck authority at invocation and result publication. Revoke after loading and replay the cached name after restart. Both must fail. If the public path cannot preserve those checks, qualify a minimal VICT composition hook before enabling discovery.

Use native Mastra ToolSearchProcessor or the actual supported public equivalent if available on the approved pins. Only authorized candidate descriptors can be searched. Small explicitly selected eager tools and discovery bootstrap may remain available by policy; a large catalog should not all be serialized into every provider request. Search returns scoped relevant metadata, load selects the exact permitted tool revision, and native continuation executes through the same VICT gate. Tool search/load helpers themselves are centrally declared and limited to that scope. Re-resolve at invocation; cache invalidation across disable, extension activation, configuration/credential rotation, schema revision, agent/route switch and restart. No separate prompt injection or independent search authority. If the native processor cannot coexist with existing governed tool bridge, document the actual gap and qualify the smallest shared adapter; if absent, review a compatible native version rather than write a competing tool-search engine. Expose the supported mode honestly while the affected JIT gate is held.

### B4. Initial useful tool set

Retain and expose the accepted real Scene Review and Daily Brief capabilities, subject to route and R0 correction disposition. Bring the native discovery/helper tools into the catalog. Audit Mastra's native provider web-search and URL-fetch tools; qualify a real governed read-only web research path on a supported provider or reviewed MCP search connection. Native provider-managed search availability and citations differ from ordinary locally executed tools: do not fabricate source records, grant broad egress or advertise a provider's tool without admission evidence. Preserve trustworthy URL/source metadata from returned results for later citation presentation. Rich multi-source research UX belongs in Stage 05. Test with fictional controlled destinations before permitted real network access. Workspace, memory and MCP tools arrive through later packages, not hardcoded example entries.

### B acceptance

| ID | Exact installed proof |
| --- | --- |
| B-G1 · Inventory completeness | Compare runtime model-visible eager/discovery definitions with centrally registered descriptors for native, extension, helper and any provider-managed tools. Every eligible item maps to the same exact admitted identity; unknown item refused. No ungoverned route. |
| B-G2 · Owner journey | In ordinary Settings inspect schema/source and configure enabled state and two agents' different allowed sets. Restart retains selections. Agent/turn restriction and unsupported model are reflected correctly. Ordinary chat executes a real previously accepted tool with its result and receipt; no mock action. |
| B-G3 · Native JIT | Register a representative collection via trusted fixtures and a real tool. Show unrelated turn does not receive entire catalog; relevant search/load obtains the allowed tool, invoke through native bridge, confirm tool trace. Hidden, disabled, stale or cross-scope IDs cannot be discovered, loaded or called. |
| B-G4 · Revocation / effects | Exercise warm-chat disable/re-enable, in-flight revocation, extension revision or schema change, permission denial, Stop, retry/restart and duplicate protected effect. Retain historical completed result without reusing old grant. |
| B-G5 · External contribution | Fresh external package adds a callable tool using the documented registration path, visible without a bespoke Settings list or new execution path; disable/remove and restart retain prior records. Source and exact native path verified independently. |

## 7. 04C — Centralized standard Skills and native just-in-time loading

**Goal:** The owner installs specialized methods as standard, reusable instruction/reference packages; the agent discovers and reads them only when relevant. Reuse the governed native skill seam recovered during R0.

### C1. Skill library and trust model

Support the Agent Skills convention (SKILL.md with frontmatter name/description and body, companion references/assets and optional scripts) through the actual native Mastra Workspace skill parser/discovery interfaces. Accept a selected folder or imported archive/data bundle with validated paths and manifest; provide editable instruction/reference content, version/digest, source provenance and agent assignment. Support owner-created text skill and imported package, duplicate/conflicting identity resolution, inspect before save, new immutable revision on edit or update, enable/disable/remove, and explicit activation of a selected revision. Retain prior revision identity for history/rollback where allowed; deletion and retention behavior explicit. Do not conflate repository development skills, user-installed runtime skills, provider prompts, MCP prompts or executable extensions.

Import only data with a constrained parser, safe extraction, normalized relative paths and actual size/resource security policies. Reject traversal, absolute/UNC/device paths, links/alias escapes, duplicate normalized paths, decompression abuse, unsupported or malformed packages. Treat included scripts as inert files by default. Loading a skill is not authorization to execute scripts, browse arbitrary host paths, run commands or install packages; any execution uses separately approved Workspace tools and isolation. Never inject all skill instructions into every turn. No accidental automatic loading of the historical Tori Builder skill. The repo-local tori-extension-builder is for external agents and must not become an installed runtime self-development skill by default.

### C2. Settings → Capabilities → Skills

List library identity, name, description, source, active revision, enable status and assigned agents. Detail allows review/edit/import/update/disable/remove and reference browsing, with clear save result, conflict and unsupported format. Assign to agents through shared settings; optional per-turn selection narrows eligibility. Expose safe last-used/revision/load/read evidence on the owning turn, without dumping private full instructions or files into a public trace. Owner can inspect the actual content and what revision was used through authorized view. Warm active chats reflect current policy for future discovery/loads, not stale instructions; historical usage remains audit data, never current guidance.

### C3. Native JIT discovery/load/read

Wire `MastraProductAgentConfig.governedSkills` in the ordinary host. The pinned top-level package does not export `openGovernedSkills`. Account for `search_skills`, `load_skill` and `skill_read` in the central catalog with their existing read-only authority. First import an inert filmmaking SKILL.md with a distinctive companion reference. Test unrelated, authorized and denied turns, then revoke or update mid-turn and retry the old reference from both agents after restart. A skill cannot grant a disabled tool.

Use the maintained native search and load path. Do not add a second loader. Supply only authorized library entries and reference roots for the exact run. Metadata can be eligible without body injection. On a relevant task, native search selects a skill, native load reads its pinned instructions and authorized companion references only when needed, and VICT traces safe identity and enforces scope. Native functions used for skill discovery/load/read are also entries in 04B, governed and visible. If reference reading is not included in the selected processor, use the supported native read primitive under the same binding; no private unrestricted reader. The agent's previous loaded content does not grant ongoing access or override revocation; on new turns exclude retired instructions from reusable context while preserving original visible transcript. Already sent in-flight model context cannot be retracted; cancel or fence subsequent actions/results according to actual policy.

### C acceptance

| ID | Exact installed proof |
| --- | --- |
| C-G1 · Real import and settings | Import a standard filmmaking SKILL.md with one reference; create/edit another distinct skill; inspect, assign to agent, update revision and reopen application. Real data and version changes, not predefined skill names. |
| C-G2 · Actual native use | Ordinary unrelated chat does not load full skill. Relevant chat on permitted live route uses native discovery/load and authorized reference read, demonstrating a distinctive instruction/reference result with safe revision trace. Instrument deterministic provider boundary to prove actual injected context and no unrelated body. |
| C-G3 · Warm revoke/update | Disable in a warm chat; discover/load/read denied; update to a new revision and enable only selected version. Old IDs/reference reads and stale in-flight authorization denied; historical trace readable and ordinary chat survives. |
| C-G4 · Isolation and safety | Another agent/session without grant cannot discover/read. Reject unsafe import/reference path and unapproved script/command. A skill requesting a disabled tool cannot make it callable. Confirm credential/privacy boundaries and no Builder guidance. |
| C-G5 · Native provenance | Installed imports, governed skill functions and actual provider/context proof use the same native R0/qualified newer public mechanism, declared through 04B and VICT. No parallel loader or hidden prompt inventory. |

## 8. 04D — Centralized MCP connections

**Goal:** Make MCP an ordinary, centrally governed connection type, not a separate implementation per extension. Add compatible native Mastra MCP client support, with both local stdio and remote Streamable HTTP for supported hosts.

### D1. Connection and transport

Qualify a public MCP client on the isolated profile. Neither `MCPServerBase` nor the LibSQL metadata stores can connect to a server. Use controlled real stdio and Streamable HTTP servers with fictional data. Prove one authorized read and denied stale schema or credential per transport before external effects. No raw client or list-tools bypass.

Verify compatible @mastra/mcp version, peer graph, native MCPClient APIs, supported protocol/transport versions and license before adding to the coordinated lock. Use native discovery and invocation, not a bespoke JSON-RPC implementation. Reuse owner-managed secret vault/reference and trusted server-side configuration. Support adding, editing, test/connect/disconnect, enable/disable, refresh discovered capabilities, remove and restart recovery. Remote connection supports explicit endpoint and supported authentication (at minimum configured bearer/header secret where appropriate and unauthenticated approved endpoint; native OAuth/refresh where supported and separately qualified). Do not require hosted Mastra Connect, and do not assume it is included in the local license. Clearly differentiate OAuth from API key or manual bearer; never ask the model to collect secrets. For stdio, use explicitly owner-reviewed local executable and argument vector/allowlisted trusted adapter, controlled environment, working directory and lifecycle; do not run downloaded commands, auto-install packages from server metadata, execute shell interpolation or let the LLM set a process path. A local MCP server may have host privileges; show that trust implication. Support only qualified local processes and declared environment. Sandboxed or low-privilege process where needed; never falsely advertise host isolation.

Remote URLs, redirects, DNS/address resolution, TLS, header forwarding and destination changes are security boundaries. Deny unapproved private/loopback/metadata destinations on remote path, except explicit separately scoped local configurations with safeguards; no credential forwarding to a different host or silent fallback. Secret changes, disconnection, endpoint or server identity changes invalidate relevant binding and stale grants. Bound/recover native connection errors, cancel/close processes and transport properly and release resources; use justified security/timeouts and owner policies, not arbitrary product caps. Do not send private transcript or files merely to list tools.

### D2. Settings → Capabilities → MCP connections

Show owner connection identity, transport, redacted configuration/auth state, actual connected/failed/disabled/unverified status, last discovery, supported MCP features, discovered tool names/descriptions/input and optional output schemas, version/digest and permission mapping. Refresh produces reviewed snapshot/diff; newly discovered or changed schema/effect/destination not automatically approved. Tool rows link into 04B, where assignment/effect policy is managed. Connection enable does not grant all tools; disconnect/disable/remove revokes eligibility across all agents and clears stale sessions, while historical results remain. Avoid two independent configuration toggles with inconsistent meanings. Connection test uses actual handshake/discovery, not fake connected status.

Catalog MCP tools as stable source-qualified identities with actual native invocation binding; duplicate tool names across servers cannot collide. If MCP resources/prompts are exposed, use native list/read/get methods and represent any model-callable helpers in 04B, with explicit resource access and untrusted prompt handling. Show unsupported features honestly; full MCP Apps interactive UI, inbound server exposure and broad prompt/resource marketplace are later separately qualified experiences, not required to complete client support. Inbound calls must never become enabled implicitly.

### D acceptance

| ID | Exact installed proof |
| --- | --- |
| D-G1 · Connect and discover | From ordinary Settings configure an actual local stdio test server and a remote Streamable HTTP test server with supported auth, see real discovered tool schemas, refresh and reconnect after restart. Fixture server is a real protocol endpoint; clearly label third-party/live scope. |
| D-G2 · Native invocation | Assign one harmless read tool to Agent A, deny Agent B. Ordinary live eligible conversation discovers/uses it through native Mastra MCPClient and VICT tool bridge; receipt binds connection, schema and scope. Prove at least one read result per supported transport; verify actual transport requests. |
| D-G3 · Changes and isolation | Two servers with duplicate names resolve correctly. Change schema, endpoint or credential; previous approval and stale loaded tool fail, new grant explicitly needed. Disconnect, disable and remove in warm chat and restart; fail closed, retain historical output. |
| D-G4 · Effects and faults | Exercise a protected fictional write with exact approval/idempotency behavior, rejection, Stop, dropped response/uncertain outcome and no blind repeat; unauthorized server, URL/path, secret leakage and unapproved local command denied. Remote or local failure does not break ordinary chat. |
| D-G5 · Centralization | MCP model-callable items are entirely in the same catalog, agent eligibility and trace as native/extension tools. No direct raw-client model-callable escape route. |

## 9. 04E — Mastra Workspace, files and multimodal inputs

**Goal:** Tori can accept actual working material, read/search it in authorized scope, produce persistent downloadable files and, through a genuinely isolated supported backend, run permitted analysis operations. Build the minimum shared workspace primitives, not a full project/document editor.

### E1. Native Workspace and file resource model

Add the missing governed VICT Workspace binding and a backward-compatible turn contract. Carry scoped resource IDs and immutable revision references from composer through [HTTP parsing](../../src/host/local-http.ts), admission and provider serialization. Preserve string-only callers. Resolve only authorized parts at the transport boundary and keep raw bytes out of transcripts. First prove persistent text upload, read, write, download and reopen, then revision-aware keyword search, structured documents and real vision transport.

Probe exact public Workspace, filesystem providers, generated tool options, mount containment, search/indexing and sandbox interfaces on the approved pins. Reuse supported native mechanisms behind VICT; Tori owns upload/download UI, user-visible resource identity, lifecycle and safe association with conversations or workspaces. Do not create an independent agent filesystem engine or unbounded local filesystem tool. Use durable workspace roots partitioned by authorized owner/workspace/session (and project scope in future), stable file identity and revision/hash, safe display name, verified type/size, parent/link provenance, creation/change status and typed access. Distinguish source upload, generated output, attachment reference and temporary execution copy. Preserve accepted original bytes and exact message attachment references; replacing a file creates new revision rather than retroactively changing historical inputs. No global shared writable root for unrelated scopes. No direct use of user-supplied host paths as trusted paths or arbitrary access to app configuration, vault, repository or process environment.

Files can be attached through ordinary composer and managed in a minimal Workspace & files surface. Show upload progress, supported type, attachment preview/name, remove before Send, pending/failure and persisted reference. Use authenticated scoped upload/download with streaming and explicit retention/quota/security policy; normalize filenames and detect actual type where practical, avoid active content execution and unsafe inline HTML. Store opaque file IDs in typed input, resolve server-side with exact access/revision check before sending to selected provider. Show if a selected file will be sent to an external model, MCP or sandbox; no unapproved forwarding. Reopen and download original or generated files through authorized references. A canceled upload or turn cannot leave a falsely committed output; maintain safe orphan cleanup and recoverable file state. Delete is a separately checked data operation with honest reference/retention consequences; do not break old transcripts by silently purging attached bytes.

### E2. Inputs and file operations

Provide practical first support for plain text/Markdown, CSV or comparable structured text, PDF and ordinary DOCX document reading where verified format extraction or native provider file support is available, and common image inputs on supported vision routes. Establish a clear exact supported-format/route matrix and a real path for text, one common office/PDF document and image. Support multiple attachments and large files according to justified resource/provider bounds with streaming/chunking/selected extraction rather than silently truncating. Complex PDF layout, scanned pages/OCR, advanced Office fidelity and full multimodal video/audio are not assumed native capabilities. Prefer native multimodal input or Workspace/read operations; where necessary use a small reviewed format adapter or sandboxed parser, not a new general RAG/ML engine. Clearly distinguish reading extracted text from a vision model seeing the actual document/image. Unsupported format, encrypted/corrupt document, missing file and route mismatch provide explicit recoverable state; don't send textual placeholder as though the model saw the image.

Enable required native file list/read/write/search helpers via 04B, with per-agent and per-scope policies, read-before-write/conflict/revision checks where appropriate. Native Workspace may auto-register multiple tools; disable unsupported or unauthorized ones, ensure no bypass via native direct helper or mount. Allow creating a new simple text/Markdown/CSV output through actual agent tool, visible on the owning conversation and downloadable by the owner after restart; safe preview only supported file types. Artifact editing/export polish belongs to Stage 05; preserve VICT typed artifact/UI capabilities.

### E3. Native search and indexing

Use native filesystem search/grep and, where public compatible APIs support safe scoped indexing, native keyword/semantic index with authorized embedding route. Qualify list/find/read from actual stored file contents. File and index lifecycle must remain coherent: update/remove/revoke invalidates prior index results and access at retrieval, including restart. Current Mastra search documentation warns that file changes and index updates are separate and per-document deletion support may differ; verify exact version. If native index cannot safely purge or isolate stale content, use current-file search for the required base and explicitly hold affected semantic feature or rebuild an isolated index, never leak stale removed data. Do not introduce a new vector database service by default; coordinate embeddings and memory in 04F/04G. Record real retrieval source file/revision and excerpts, not invented citations.

### E4. Execution safety

**E-G4 remains held on Windows.** The audited native backends cover macOS and Linux. Qualify the actual Windows deployment with mount, process, network, cancellation and cleanup tests. Keep commands disabled with a visible reason until proven. Other file operations can proceed independently.

Qualify a native Workspace Sandbox adapter or compatible reviewed external isolated execution adapter. OS/process isolation and scoped mounted file permissions are required for untrusted code, not merely a working directory, application path prefix or string filter. The ordinary Windows owner host is important; if local sandbox is not an actual security boundary on that host, use a separately authorized genuinely isolated supported backend (with explicit file egress, credentials and cost) or hold command execution on that host. Do not add a general unsafe shell as a workaround. Plain file tools remain available independently. Command tools default off until owner grants and supported isolation is proven. Limit mounted paths, network and environment, prevent access to unrelated workspace, app code, credentials, host devices and unauthorized writes, and account for subprocesses/cleanup. File-tool write denial must not be bypassed by command mount. Reuse native cancellation, result capture and VICT effect governance; keep actual stdout/stderr/output files available via scoped artifacts when safe. Prove one modest analysis such as read a fictional CSV, calculate totals and produce a new result file within the isolated workspace; no requirement for a full coding IDE or arbitrary code execution on every host.

### E acceptance

| ID | Exact installed proof |
| --- | --- |
| E-G1 · Ordinary attachments | Upload text/Markdown, structured data, a supported PDF or DOCX, and image through ordinary UI. Bind exact revisions to a turn; verify actual model/file input or extraction path, image vision on permitted supported route, and honest unsupported route/format. Remove draft attachment; preserve accepted messages and bytes through reload. |
| E-G2 · Persistent workspace | Agent finds/reads the authorized file, writes a new output in native Workspace through 04B, owner previews/downloads actual bytes and sees the same revision after restart. Separate scoped agent/session cannot list, read, edit or download without grant. Conflict and stale reference refused. |
| E-G3 · Search and lifecycle | Find distinctive content in actual file; after revision change or access revocation search/read reflects current allowed version, not stale indexed text. Verify deletion/retention/refusal policy, path traversal, symlink/alias and unsafe active-content handling. No global file exposure. |
| E-G4 · Safe execution | On a genuinely qualified host/backend run bounded fictional data analysis with resulting file, show actual process isolation, denied escape/read/write/network as policy specifies, Stop and cleanup; no host credentials or owner files. Unsupported host stays disabled and clearly explained; hold required unsupported execution until owner disposition. |
| E-G5 · Native integration | All exposed file/search/command tools appear in central catalog with proper scope, native Workspace/backend binding and receipts. No second filesystem engine, direct unsafe shell or simulated attachment. |

## 10. 04F — Context and memory

**Goal:** Give agents continuity over time while keeping the owner in control of what is remembered, which past context can be recalled and which auxiliary models may process it. Reuse Mastra native memory, not a parallel conversation or memory engine.

### F1. Distinguish history, memory and context

First qualify a local/shared VICT adapter on the pinned LibSQL line. Preserve authorized branching history. Start with opt-in thread-local working memory, inspect, correct, revoke and reopen. Test conflicting writers with revision checks or serialization because the probe did not establish atomic merge. Do not silently migrate to hosted Postgres or just enable flags. Then qualify observer and reflector jobs, source-backed recall and semantic search with explicit roles. `MastraMemoryService.createSourceRecallCapability` is an instance method for source recall. Vector search needs its own proof. F-G3 and F-G4 remain open.

| Native concept | Required product behavior |
| --- | --- |
| Message history and threads | Preserve existing authoritative durable conversation and message versions; context window selection is not deletion. Authorized user can resume and search/browse history. |
| Working memory | Optional structured persistent facts, preferences or goals for the authorized thread/resource; inspect and correct. |
| Observational memory | Optional native observer/reflector compression for long-running context, with exact role-model configuration and scope; original source history retained. |
| Semantic recall | Optional native retrieval via compatible vector store/embeddings and scope filters; surface source conversation/message provenance. |
| Explicit context | One-time scoped file/artifact/skill or selected past content passed for a particular turn; not automatically a permanent memory grant. |

Audit the exact installed local Memory artifact, native VICT history/readback/recall and available stores; respect the R0 source-provenance recipe. Use native resource/thread and memory options, with an explicit mapping from Tori owner, workspace, agent or session/thread to authorized scopes. Same owner does not mean every agent has every thread. Default to existing conversation-local behavior and no new cross-chat personal memory without owner opt-in; use native resource-wide recall only for an explicitly approved scope. Future Projects should be able to constrain shared memory without changing underlying thread authority. Distinguish message version branches and actual visible history from unrelated or discarded versions. Do not pass private Thinking, credentials, raw control envelopes, unrelated tool outputs, rejected/stale/unapproved effects or unauthorized context into memory processors or embeddings. Preserve existing private approved Thinking retention policy without treating it as memory input.

### F2. Settings → Knowledge & memory

Show actual policy and scope for each agent/authorized resource, whether conversation context, working/observational memory and semantic recall are enabled and configured, model/embedding/storage dependencies, retention/inspection/correction controls and unavailable reasons. Do not invent a “memory enabled” flag that leaves background observers or recall callable. Owner controls eligible scopes, selected role models, token/context policies and budgets where supported, can turn future learning/retrieval off independently from transcript retention, inspect persisted derived memory with clear provenance/limits, correct a selected working-memory fact and remove selected derived memory where supported. Explicitly distinguish clearing a derived memory/index from erasing original conversation/file sources, which may still allow relearning; show actual deletion semantics and any held deletion path. Do not silently enable previously unavailable permanent chat deletion. For data the native memory API cannot safely inspect/correct/purge, hold that subfeature with actual limitation and disable corresponding automatic retrieval until an approved path exists. No mock edit or “forget” claim without verified state change.

Provide minimal authorized conversation search/browse (literal/history-native and optional semantic recall) through existing history/memory store, plus provenance in agent retrieval. Owner-wide cross-chat access is opt-in; search over current authorized scope only. Do not require a separate search engine or advanced Knowledge/RAG product in Stage 04.

### F3. Auxiliary execution and lifecycle

Configure native memory provider/options, observer, reflector, embedder, vector store and any memory tool as actual supported resources/roles. Resolve exact connection/model at admission and use, no env-global secret or workspace-default fallback when a different role was approved. Background observation, reflection and embeddings are additional calls with data egress, latency and cost: explicit owner enablement, provider and scope; use native mechanism and existing governed event/worker path, not a second background runner. Configure thresholds and resource budgets with justified defaults; native memory can condense what is sent to the model without dropping original stored content. Stop, revoke, disconnect, update and delete invalidate queued or in-flight publication/retrieval where applicable. Memory calls that fail or hit model limits must not silently lose transcript, corrupt derived state, replay effects or fabricate recalled facts. Show honest degradation and recovery. Native recall/inspection helpers callable by the model are entries in 04B, not hidden auto-injected tools.

### F acceptance

| ID | Exact installed proof |
| --- | --- |
| F-G1 · History preservation | Continue a chat across model switch/restart, preserve full original and edited versions; demonstrate context management on long history with no loss, honest context limits. Existing private Thinking stays out of memory/provider replay. |
| F-G2 · Working memory | Opt in for a permitted agent/resource, record distinctive fictional fact, inspect actual native state, recall in authorized later turn, correct it and verify subsequent use of corrected fact. Disable learning/retrieval and verify no stale reuse in warm chat/restart. |
| F-G3 · Observational memory | Configure supported exact observer/reflector models, produce enough representative history to trigger native observation/reflection under a documented test policy; prove persisted observations and later recall with original message availability. Audit auxiliary requests, cost/role bindings and no unrelated or private payload. Deny revoked/unsupported route, recover from auxiliary failure. |
| F-G4 · Semantic recall and search | Use qualified native vector/embedder storage with fictional distinct conversation facts, actual authorized retrieval and source provenance; verify same-resource permitted recall and denial across disallowed agent/workspace/thread/version. If embedding/backend support is not yet safe, keep it unavailable and hold the requirement pending review, not a fake semantic search. |
| F-G5 · Control and retention | Actual derived memory inspection/correction/removal supported by native path; stale results/indexes/queued observations cannot restore revoked data unexpectedly. Distinguish retained original history, future learning and erasure. Restart and denied access proofs; no parallel transcript store. |

## 11. 04G — Provider completeness and exact capability routing

**Goal:** The owner chooses intelligence rather than waiting for a developer to add each model. Reuse and extend the existing native installed model catalog and provider settings. This is capability completeness for the qualified framework and routes, not a promise that every internet model or auth scheme works.

### G1. Enumerate rather than hardcode

Use current listMastraRouterProviders/checkMastraRouterModel/prepareMastraRouterModelFactory or the actual public supported equivalents, plus existing registered provider adapters and exact capability projection. Preserve provider connection CRUD, test, credential rotation/removal, custom endpoint validation, allowed model choices, agent selection and default. Dynamically expose the complete eligible catalog of providers/models the installed native router supports. Distinguish catalog advertised, configuration supported, connection tested, model actually qualified and unsupported/unknown. Do not hardcode a historical number of catalog choices (R0 observed 317), rely on a moving online model list, or add one bespoke Tori adapter per ordinary native API-key provider. If an upstream provider entry cannot be configured due to unsupported authentication/SDK/license, show honest unavailable reason and record coverage gap, not a fake usable option. Retain existing exact ChatGPT Plan and Z.AI Coding Plan/standard Z.AI boundaries; no implied identical entitlement, Thinking, tools or model list across auth routes. Subscription sign-in, gateway access and API key are distinct. Use supported authorized authentication only; do not bypass entitlement or provider policy. Custom compatible endpoints require explicit owner registration, server-side validation and unknown capability defaults.

### G2. Capability descriptor

Extend the shared installed route/model/connection capability resolver rather than build per-feature lookup tables. Include supported text/chat/stream, approved Thinking display and retention/continuation format, native tool calling and relevant processor compatibility, structured output, image/file input types, embedding roles, available output modalities and any applicable context/provider limits or special auth. Separate advertised capability, experimentally qualified capability, connection permissions and actual selected policy. Native provider web-search/fetch/media and other provider-managed tools are part of 04B only where authorized and accurately mapped; unsupported/unknown stays unavailable or explicit experimental state outside standard grants. Settings, composer and server admission read the same resolver. Credential/config revision, selected route, model and exact provider driver cannot silently diverge. Do not rely on name patterns or “OpenAI-compatible” to infer reasoning, vision, tool or structured output support.

For agent turns select model/route and supported mode as existing UX; changing agent/model re-evaluates tool/skill/memory/file eligibility and does not silently drop accepted conversation or replace user choice. Explain unavailable tools or attachments before sending where possible, retain draft when selection changes. Preserve real approved Thinking alongside tools for eligible routes, and provider-required private continuation separate from display and later memory. Unsupported raw private reasoning never surfaced, reconstructed or passed to unrelated turns.

### G3. Separate role bindings

Use owner configuration for main conversation agent, optional memory observer/reflector, embeddings, permitted auxiliary summary or workflow roles and supported sandbox/search providers. Reuse exact typed connection/model bindings and credential port. No automatic credential sharing, default fallback, hidden hosted gateway dependency, or unapproved provider requests. Distinguish default for Settings/native timer from exact admitted connection for chat-triggered work, including corrected Daily Brief semantics. Respect provider limits and explicit operational budgets. Route-specific capabilities/entitlements are recorded on actual request and safe trace. Expand model types for future voice/image generation only as truthful metadata/qualified adapter seams; do not require new voice/video/image generation feature or SDK upgrade in Stage 04.

### G acceptance

| ID | Exact installed proof |
| --- | --- |
| G-G1 · Catalog parity | Compare owner-facing setup catalog, allowed models and metadata to full selected installed native enumeration plus reviewed special/custom routes. No hardcoded counts, duplicate omissions or unsupported configurations advertised as usable; per-item reason and dynamic mapping evidenced. |
| G-G2 · Real configuration | Add, test and use two genuinely distinct approved live provider/model routes through ordinary Settings/chat, including the owner-priority existing routes as permitted. Switch in same history; preserve agent selection, live approved Thinking/tool trace and restart. Use a qualified vision route and role model/embedding where required by E/F. Distinguish intercepted checks from live results. |
| G-G3 · Exact boundaries | Different same-endpoint credentials, absent/different defaults, rotate/disconnect, wrong route/model, unavailable tool/vision/Thinking/embedding capability and custom endpoint refusal. Verify provider request shape/secret reference and no unintended fallback; no secret bytes in evidence. |
| G-G4 · Cross-capability agreement | UI catalog/agent assignments, next-turn controls, tool/skill/MCP/workspace/memory admission and auxiliary roles all use the same capability and authority decisions. Unsupported feature does not break plain chat. Revalidate approved old route semantics and private/public history. |

## 12. Integration, qualification and handoff

### 12.1 Implementation programme

Use one integration lead across Tori and VICT, maintain exact base/head, dependency/change ledger and one coordinated package receipt per integrated candidate. Parallel tasks have disjoint ownership and documented prerequisites; do not create another stacked unmerged patch chain. Use the maintained Tori-alpha profile to build/replay updated framework source and regenerate verified lock and package receipt under a distinct reviewed version identity. Test stable VICT root/other consumer compatibility for affected shared changes. Source first, package second, Tori integration third; all affected source/receipt/Foundry/extension-skill changes travel together. No untracked overlay or restored retired Core archive. A passing framework unit test is not a Tori product pass.

Suggested task groups (lead may subdivide based on exposure audit without changing acceptance):
- S4-001: entry, A2 exposure matrix and Foundry brief; S4-002: shared catalog/admission contracts and settings integration.
- S4-003: tool management and real native JIT; S4-004: skills library/import/native JIT; S4-005: MCP connection and catalog adapter.
- S4-006: native Workspace/file intake and output; S4-007: scoped search and isolated execution; S4-008: native memory policies/retrieval; S4-009: provider/role catalog and compatibility.
- S4-010: cumulative native product and security regression; S4-011: independent clean install, exact release qualification and owner walkthrough.

These IDs are planning labels, not claims that tickets exist. For each task: owner, exact base, native exposure row, product journey, authority/denial, source location, tests/evidence and integration handoff. Do not create optional speculative tasks simply to fill a matrix. Owner sees a real working slice for each package.

### 12.2 Integrated owner demonstration

On the exact final candidate, one ordinary Tori installation (not separate preview launchers), use fresh fictional data and authorized connections:

1. Open and resume chat. Inspect the central Settings catalog, register/configure an externally authored tool, import a filmmaking skill and configure two agents with different capabilities.
2. Add actual local and remote MCP connections, approve a harmless scoped tool. Attach fictional storyboard text/document and image; select a vision-capable qualified model; ask for a review referencing earlier authorized memory and the skill's method. Show actual JIT discovery/load, admitted tool and MCP result, truthful route capability and ordered trace. Use a permitted read-only web research tool or source-backed MCP search where qualified. Create a revised output file with source references, download and reopen it.
3. Enable a narrowly scoped native memory policy, recall a fictional preference from authorized history; inspect/correct/revoke it. Demonstrate native memory processing and controlled retrieval evidence, not a manually inserted remembered answer.
4. Switch to another agent or unsupported route, confirm it cannot access unauthorized skills/tools/files/memory and that ordinary chat continues. Disable MCP/skill/tool in warm chat, revoke stale invocation, preserve completed historical records. Demonstrate Stop, interruption, restart and truthful uncertainty without duplicate effects.
5. Use actual qualified isolation for a small analysis and file result on supported backend. Recheck old Daily Brief, Scene Review and extension lifecycle, including native timer, UI card, data retention and disable/re-enable in the same installed build.

Each step may use the appropriate qualified route; do not force one model to support all modalities or manufacture a feature not supported by that provider. Native fixture tests are required for denial/race cases; supported ordinary live paths require permitted live proof. A real protocol/sandbox fixture establishes the actual interface, not a claim that arbitrary third-party servers or all models are qualified.

### 12.3 Final acceptance matrix

| Gate | Closure requirement |
| --- | --- |
| S4-G01 · Entry / native evidence | A-G1–G3, exact installed exposure matrix, R0 correction disposition and no Builder revival. |
| S4-G02 · Tools | B-G1–G5, one governed complete model-callable catalog, JIT discovery and no bypass. |
| S4-G03 · Skills | C-G1–G5, real imported standard skills, native just-in-time, reference scope, revisions and revocation. |
| S4-G04 · MCP | D-G1–G5, native compatible client and both required transports, true invocation and centralized permission. |
| S4-G05 · Files/workspace | E-G1–G5, real upload/read/image/download/search/recovery, scoped safe execution with explicit host qualification. |
| S4-G06 · Memory | F-G1–G5, durable native history and opt-in memory/recall, actual scope, correction/retention and auxiliary model routing. |
| S4-G07 · Providers | G-G1–G4, full eligible installed catalog, exact route/model/role semantics, verified supported live use. |
| S4-G08 · Previous behavior | Accepted Stages 01–03, retained R0 tool/skills/privacy/storage/extension/provider changes and applicable live/correction proof rerun on affected exact candidate. Existing held items declared, not silently waived. |
| S4-G09 · Safety, limits and recovery | Access isolation, stale/revoked action refusal, secret protection, untrusted import/response handling, no uncontrolled shell/egress, idempotent protected effects, full accepted content and D11, clean recovery/restart/Stop. |
| S4-G10 · Product / Foundry / release | Independent fresh source/pack/install reproduction; real ordinary UI desktop/narrow/keyboard; one owner walkthrough and safe inspection/receipts, exact upstream/Tori source and packages, no undocumented patches or active experimental Builder. |

A gate cannot pass because its UI exists, because an upstream documentation page describes a feature, because a stub returns expected text, or because a previous branch passed a different test. Use actual declared runtime path, installed native interface, expected positive and negative result. Mark PASS, FAIL, HELD or NOT APPLICABLE with rationale; only owner-approved scope changes may remove mandatory requirements. If a required version/export/license/host/provider/credential is unavailable, keep affected path disabled and present an actionable hold with minimal alternative. Preserve progress on unaffected capabilities; no aggregate pass count masks a failed gate.

### 12.4 Evidence, rollback and closure

Maintain docs/evidence/04-standard/ (distinct from original experimental docs/evidence/04). Include the exposure matrix, baseline/pack receipts, Foundry journey-to-action/receipt table, per-package test and browser evidence, integration ledger, supported route/format/host matrix, effective limits audit, security/refusal/recovery evidence and independent verification. For every claim record exact Tori and VICT source/profile/build, lock/hash, declared/runtime binding, scope and data identity (sanitized), commands, actual results, live/fixture distinctions, failed/held proof and practical limits. Do not commit secrets, private owner content, private model payloads or machine-specific credential paths. Reuse exact earlier evidence only where the behavior/dependencies/path are unchanged and the reviewer justifies it.

Independent reviewer starts from fresh source and the exact package provenance, verifies clean Linux and owner-priority Windows/MyTingkap or current approved host, runs affected full regression and ordinary browser journeys, checks installed declaration and actual receipts. Measure relevant startup, first streamed reply, catalog search/loading and file/memory operations with provider latency separate; use observed baseline and justified operational budgets, not invented fixed performance thresholds. Provide safe isolated rollback to prior coherent source/package set and data compatibility/backup plan; no unapproved owner-workspace activation, schema downgrade or irreversible migration.

Submit one cumulative review: exact VICT/profile source candidate and package receipt, Tori candidate/PR, qualification verdict and known limitations, clear supported feature inventory and owner walkthrough. Merge upstream maintained source first and revalidate exact resulting package identity before product merge; R0 stable/root separation and release governance remain. Owner approves stage closure; publication/deployment or real data migration separately authorized. Update STATE.md, decisions, active roadmap, Foundry and external extension-builder skill to match final source and commands. Stage 05 begins only with an accepted Stage 04 handoff, not from the experimental branch.

## 13. Deferred work and next direction

Stage 04 does not implement in-app Builder/self-evolution, arbitrary dynamic executable extension installation, marketplace, broad inbound MCP server product, MCP Apps gallery, complex Projects experience, full editor/canvas, all document format rendering/OCR, unrestricted coding agent, advanced knowledge/RAG service, voice or image/video generation, a new worker/scheduler framework, collaboration/team product or public deployment. Existing accepted capabilities remain. The native exposure inventory can identify reusable upstream paths for them without promising delivery. Q01–Q21 remain useful architectural qualification references, not a demand to ship every fixture before daily use.

Stage 05 will build polished daily experiences over the qualified shared foundations: projects and shared context, richer research/citations, artifacts and exports, document/data analysis, optional memory/knowledge improvements and background task UX. Stage 06 covers maturity, reliable installation, security, backup/recovery, performance, upgrades and owner release qualification. Scope each separately.

**First task after implementation authorization.** Reconcile the R0 evidence, complete the Foundry brief and 04A matrix, correct provider parity and purpose handling, and record the dependency checks. Show the existing Scene Review path, missing policy changes and one allowed and denied journey proposed for 04B1. Keep the internal Builder archived.
