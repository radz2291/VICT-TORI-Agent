# Architecture decisions

Stage 00 establishes the fresh Tori direction. Decisions below record the accepted requirements and the design chosen for the closure candidate. The master specification defines the contracts. The current stage record defines authorization.

| Decision | Basis | Consequence and proof |
| --- | --- | --- |
| **D01 · Fresh application and repository ownership** | Owner clarified on 6 December that the earlier TORI platform was abandoned and named the official repository on 7 December. | New source, declarations and data. Keep accepted investigation evidence under its historical scope. Record each stage and handoff in this repository. [Stage 00 closure](../stages/00-architecture.md) |
| **D02 · Keep the governed Mastra execution path** | Owner accepted the investigation on 6 December. The pinned VICT/Mastra fixtures show scoped execution, authorized tool invocation boundaries and public stream evidence. | VICT admits and receipts. Mastra executes. Tori owns the product configuration. Resolve each turn once and preserve admitted bindings through recovery. [Investigation](MASTRA-VICT-INVESTIGATION.md) · [Master specification](MASTER-SPEC.md#3-conversation-turns-and-provider-ownership) |
| **D03 · One application, multiple contributions** | Owner amendment 1 on 7 December. The stock composer and native scheduled assembly have singleton restrictions. | Extend VICT's native collection path and qualify it in installed packages. Two profiles are required in Stage 01. Multi-workflow and multi-schedule dispatch are required in Stage 02. Preserve single-entry consumers. [Baseline evidence](../evidence/00/README.md) · [Amendments](MASTER-SPEC.md#8-vict-amendments-and-limits) |
| **D04 · Self-evolution uses Foundry** | Owner amendment 2. CF03 has qualified lanes for Briefing, Trace, Scaffold, Playbooks, Operator and Healer. | The build extension composes these instruments, stages a versioned change, and leaves activation to the separately scoped owner decision. Stage 04 proves the native loop and repair. [Self-evolution contract](MASTER-SPEC.md#7-how-tori-changes-itself) |
| **D05 · Replaceable workspace surfaces** | Owner amendment 3. The initial conversation experience should survive changes in how work is requested or displayed. | The work session and VICT admission contracts survive replacing the Conversation module. Stage 03 exercises a second surface against the same work and history. [Workspace contract](MASTER-SPEC.md#5-workspace-interactions-and-artifacts) |
| **D06 · Integration goes both ways** | Owner amendment 4. Each direction has a different actor, grant and result boundary. | Govern Tori's external calls through scoped connectors and admit external callers through authenticated, declared agent invocations. Q19 and Q21 are separate installed proofs. [Qualification matrix](MASTER-SPEC.md#9-extensibility-qualification-matrix) |
| **D07 · Prove distinct live models and isolation** | Owner amendment 5. The audit's two native provider routes used the same underlying model and did not demonstrate concurrent product sessions. | Require distinct concrete live model identities, preserved same-session history, overlapping independent agent runs, selective Stop and scoped evidence. [Stage 01 acceptance](../stages/01-minimal-core.md#acceptance) |
| **D08 · Private single-host starting lane** | Stage 00 design default. It fits one owner's workflow and the verified CF03 SvelteKit/SQLite starting lane. | Qualify that first host and preserve browser/device independence. Report native desktop and hosted support only against their own evidence. [Starting evidence](MASTER-SPEC.md#starting-evidence-and-design-decisions) |
| **D09 · Native display-approved reasoning** | Owner amendment 6 on 7 December. Pinned Mastra supplies a native reasoning lifecycle, VICT's v1 stream deliberately excludes it, and VICT already has a Reasoning component. Exact provider eligibility is a separate fact. | Add a negotiated VICT stream version with separate reasoning and summary types behind server-side classification. Use the existing UI to render live approved text alongside independent activity, tools and answer. Preserve v1, keep reasoning text transient in Stage 01 and require live browser, Stop and privacy proofs. [Native contract](MASTER-SPEC.md#native-reasoning-streaming) · [Stage 01 acceptance](../stages/01-minimal-core.md#acceptance) |
| **D11: No arbitrary capacity ceilings** | Owner cross-stage requirement recorded after Stage 00. | Audit Tori and VICT/Mastra limits. Prefer native until-completion-or-cancel, keep necessary provider/security/infrastructure bounds explicit, and distinguish opt-in owner budgets. No silent truncation. Verify the 8,000-character inherited gate and exact long-content behavior from Stage 01 onward. |

When a decision changes, add a dated entry with the owner or evidence basis, the superseded decision and the affected stage criteria. Retain the earlier record.

## D11 · Justified limits and full content

On 7 December, after Stage 00 acceptance, the owner required every stage to audit its effective limits. The pinned VICT turn command rejects input over 8,000 UTF-16 code units. Legacy generation and execution contracts have fixed ranges, and the existing cancellation-only mode bypasses step and tool counts. [Limits audit](../evidence/01/limits-audit.md)

Use cancellation-only execution by default, provide optional explicit budgets and remove arbitrary ceilings from Tori's installed paths. Amend VICT where the contract belongs to it. Classify remaining limits and preserve full accepted content. A10 and the shared gate apply from Stage 01. [Governing rule](MASTER-SPEC.md#limits-and-data-integrity)

## D12 · Confined Windows transport for Stage 04

On 11 December 2026, the native MyTingkap proof reproduced Node's failure to start under the required capability-free LPAC. Use a Windows Job and LPAC to host the pinned QuickJS WASI guest inside the Wasmtime Pulley interpreter. Keep the same declared program semantics, host-side attestations, typed broker and exact VICT release authority. Secure the guest with no filesystem or network grants and an explicit resource budget. This decision covers the isolated Windows preview. [Worker evidence and bounds](../evidence/04/mytingkap-native-preview.md)

## D13 · Full lifecycle in the disposable integrated review

On 14 December 2026, the owner requested a single compiled Stages 0–4 review workspace. The integrated Windows launcher previously stopped at Prepare and Try. The launcher may now open the existing exact Stage 4 Operator for the fresh workspace it creates. The coordinator binds that authority to the workspace directory and preserves the existing no-activation guard for other live launchers. The normal approval still binds the candidate, validation and simulation, base release and selection occurrence. The installed record adapter uses the same VICT write decision for each chat record. The rollback review derives its target from the immediate preceding selection and the verified installation receipt. [Integrated lifecycle review](../evidence/04/integrated-lifecycle.md)

## D14 · Native just-in-time extension skills

On 14 December 2026 MYT, the owner approved documenting native JIT skill loading upstream in VICT–Mastra, with Tori's Builder as the first consumer. Use Mastra's maintained skill runtime, not a new Tori loader. VICT authorizes the scoped active extension revision and continues to enforce schemas and approvals; Tori composes its extensions and preserves history. Disable and revision change invalidate the old skill's active discovery, reads and injection even in a warm chat. Never substitute a skill for an accurate executable tool contract. [Stage 04 acceptance](../stages/04-film-practice-log.md#native-just-in-time-builder-skills) · [Mastra skill search](https://mastra.ai/reference/processors/skill-search-processor)

The owner subsequently authorized implementing the upstream adapter, consuming the audited pin in cumulative Tori, and fixing the field-name contract in a separate change. The isolated Windows proof and source reviews passed with controlled responses. The live walkthrough and owner acceptance remain separate review gates. [Native Builder skill evidence](../evidence/04/native-builder-skill.md)

## D15 · Separate tool and skill governance

Record the owner’s 14 December 2026 review direction. Tools and Skills are not one management surface, catalog or grant. Tori offers separate Settings pages; installed extensions declare contributions separately; the trusted host computes effective access from current workspace and agent policy. Tools use VICT admission, validation and effect approval. Skills use VICT–Mastra’s scoped exposure of native Mastra discovery/load/read. The host fails closed before exposure, invocation or injection as applicable; nothing gains runtime access by going around its governed path. An extension may supply both, but skill availability gives no tool authority. Normal chat shows what the AI called, not VICT administration; exact event details remain available for diagnosis. [Stage 04 gates](../stages/04-film-practice-log.md#cumulative-review-revisions--14-december-2026-myt). This records the requirement, not implementation or acceptance.

## D16 · Shared provider capability resolution for Stage 04

VICT–Mastra resolves exact connection, route and model capabilities for chat,
native tools and user-displayable Thinking. The installed adapter supplies
its own exact model capabilities from the configuration that prepares requests.
Thinking requires the same approved source in the active host display port.
Catalog availability and account permission remain independent inputs. Settings and
trusted admission use the same decision. Builder declares chat and native tools
as requirements. The host checks the current connection, actor, agent assignment,
extension revision, selection and approvals before any tool is available.
Unknown support stays unverified. Native tools and the Thinking display policy
remain independent. The host does not select another model automatically.

Ordinary ChatGPT plan chat remains an account sign-in route. In the isolated
cumulative Windows review, GPT-6.2 Sol can use the Builder qualification through
the public OpenAI Responses SIWC contract. Namespaced functions remain native
VICT–Mastra tool calls. The adapter handles opaque provider continuation only
within the same governed turn and keeps display-approved summaries separate.
This source and controlled qualification do not grant provider access or an
owner installation decision.
[Stage 04 proof](../evidence/04/chatgpt-plan-builder.md)
