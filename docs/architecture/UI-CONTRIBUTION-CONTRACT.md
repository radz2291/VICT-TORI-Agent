# Tori — UI Contribution Contract

**Version 1.0 · 7 December 2026 · Proposed implementation contract for owner review**

Companion to the [Shell & Interaction Constitution](UI-SHELL-CONSTITUTION.md), [UI product experience](UI-PRODUCT-EXPERIENCE.md) and [master specification](MASTER-SPEC.md#4-extension-contract-and-lifecycle). This is a logical contract and qualification target, not an assertion that a new schema or resolver already exists.

## 1. Ownership and reuse

Tori owns product semantics: which UI roles its shell exposes, what each role means, the owner's selected composition and preferences. VICT owns native application/UI declarations, validation, catalog, action binding, rendering, inspection and governed release selection. Extensions supply domain functionality and describe contributions; they do not write directly to the shell or grant themselves privileges.

The pinned CF03 baseline already exposes relevant building blocks:

| Inspected source at 4bfac026 | Existing mechanism to exercise first |
| --- | --- |
| [SDK application](https://github.com/radz2291/vict-02/blob/4bfac02691539cb9f02aef3b7753a1030e99b2cf/packages/sdk/src/application.ts) | Application routes, navigation metadata, screens, regions, view/form/action bindings, surface/disabled conditions and theme declarations |
| [SDK application v3](https://github.com/radz2291/vict-02/blob/4bfac02691539cb9f02aef3b7753a1030e99b2cf/packages/sdk/src/application-v3.ts) | UI document screen references and application declarations |
| [UI authoring](https://github.com/radz2291/vict-02/blob/4bfac02691539cb9f02aef3b7753a1030e99b2cf/packages/ui/src/authoring.ts) | Native registered authoring contracts, declared slots, placement/data rules, implementation compatibility and catalog discovery |
| [Authoring semantics](https://github.com/radz2291/vict-02/blob/4bfac02691539cb9f02aef3b7753a1030e99b2cf/packages/ui/src/authoring-semantics.ts) | Materialization and semantic diagnostics against native registry |

These are source findings, not an installed qualification of an extension-driven shell. Before adding a new contract, map each required semantic to the exact Stage candidate's public authoring/renderer path and exercise it in a clean installed consumer. Reuse A3 (native conversation surfaces), A4 (release and installed description), A7 (composition of multiple contributions) and A8 (Foundry). If a general gap remains, record the failed native proof and make the smallest reusable VICT amendment, including authoring guidance and compatibility tests. Do not add a parallel renderer, command bus, navigation registry or condition language merely to implement the example below.

## 2. Contribution semantics

The extension manifest describes what it contributes; the composed declaration and selected release resolve what is installed. Contributions are passive, bounded data until compiled, authorized and activated. Each declaration carries a stable namespaced identity and an exact owning extension/revision or core module reference. Supported kinds grow through versioned native catalog contracts rather than a speculative list of all future UI widgets.

| Logical kind | Purpose |
| --- | --- |
| Destination / collection | Navigable primary experience and associated resource list |
| Surface / panel / view | Primary or secondary work presentation, including an artifact view |
| Action / operation control | Bind a command or setting to the appropriate target and lifetime |
| Object action | Bind a contextual command to a typed object/selection |
| Inspector / activity / interaction | Project authorized read or decision state |
| Settings contribution | Persistent, scoped configuration fields and governed update actions |

For each contribution the native representation must be able to establish:

| Semantic | Required meaning |
| --- | --- |
| Identity and ownership | Stable ID, revision, exact source/contributing module, compatible dependencies |
| Kind, subject and scope | What it represents, affected target type, operation/session/workspace/environment lifetime |
| Binding | Exact declared route, registered view/component or governed action and input/output references |
| Placement intent | Requested semantic region/role and compatible target surface, with grouping/order preference if useful |
| Presentation | Readable label, optional native icon, accessible name, requested emphasis, destructive/decision semantics |
| Availability | Relevant context and required contribution/capability; no arbitrary executable predicate from an untrusted manifest |
| Enablement | Eligible but currently executable or not, with safe explanation; separate from visibility and server authority |
| State and navigation | Stable selected state, status, focus behavior and fallback where applicable |
| Lifecycle | On disable/remove, stop presenting new actions, preserve authoritative history/data, recover active selection safely |

Prefer deriving these from existing native declarations; do not duplicate fields merely to match this table. A presentation preference is not a permission, permission request, or guarantee of prominence. An approved owner policy or selection may pin/reorder compatible items where supported; an extension cannot promote itself to primary or blocking status.

### Illustrative contribution intent (not an accepted wire schema)

```yaml
# Logical example only. Translate into native VICT declarations before compiling.
id: example.research.search-action
kind: action
scope: operation
target: active-agent-turn
presentation:
  preferredRegion: local-actions
  group: capabilities
  emphasis: secondary
  label: Research
binding:
  actionRef: example.research.search@1
availability:
  requires: eligible-research-capability
```

The logical example says research helps the next task; it does not create a Research sidebar destination, provide a credential, or authorize a call. The selected release's native action contract owns the actual input, effect and permission.

## 3. Deterministic resolution

```mermaid
flowchart LR
    A[Core and extension declarations] --> B[Native catalog and validation]
    B --> C[Resolved composition and release lock]
    C --> D[Authorized context and preferences]
    D --> E[Shell role and available space]
    E --> F[Native view, menu or toolbar]
    F --> G[Typed intent to VICT]
```

**Compile/preview:** Resolve compatible enabled modules in dependency order; validate contribution IDs, exact native bindings, target roles/slots and revision compatibility. Reject conflicts, dangling references, unsupported required slots, undeclared effects and misleading primary/decision placement. A conditional optional contribution may be omitted with a truthful diagnostic. Distinguish a package disabled for a workspace from a missing implementation. Imports alone do not activate a view or command.

**Runtime:** Use the current selected release and live grants to resolve authorized context. Filter irrelevant entries; resolve enablement and effective settings; order deterministically by semantic role, owner-approved grouping/preferences and stable identity. Use native placement and overflow mechanisms; when a preferred placement is unsuitable, use an explicitly supported, scope-preserving fallback or report a diagnostic. Never silently put a global action in an object menu or invent a route. Critical task controls and required decisions retain discoverable presentation regardless of crowding. If there are many entries, group, search, collapse or paginate rather than drop them.

**Invocation:** Resolve target identity on the server and admit the same native action from toolbar, menu, keyboard, other surfaces or authorized external caller. Treat the browser's context and selected IDs as intent, not authority. Recheck release, grants, object scope and stale revisions. An extension can use only approved native components or the explicitly qualified worker/renderer boundary in the master specification. No arbitrary HTML/script injection, host imports, direct state mutation or bypass of VICT action admission.

**Update/removal:** Candidate approval binds exact compiled declaration, contribution set, implementation digest, configuration and grants according to the master release contract. Re-resolve on selected release change and workspace enablement. Disable closes new invocation and hides its entry; current authorized runs and settled receipts remain truthfully inspectable under policy. If a view disappears, return to an eligible surface with a readable explanation. Preserve objects, drafts and history consistent with the domain retention rules; deleting data is separate. Restore compatible old composition through governed rollback with current revocations intact.

## 4. Inspectability and review

Use native application description/App Map and source-backed evidence to show installed destinations/surfaces, contribution ownership, action links, permissions and actual resolved native bindings. If a runtime placement or visibility link is not observed, label that coverage gap rather than invent an edge. Use preview/review for a concise placement diff: added/removed/moved controls, changed primary experience, changed scope or defaults, new permission request, disabled and missing targets. The owner should understand the change without reading code. Changes in layout, logic or executable content participate in the same approval and lock model; do not make a separate ungoverned UI plugin lifecycle.

Foundry must discover and respect the shell constitution and qualified native catalog/placement rules. When Tori authors its own extension, its builder supplies contribution intent and a reviewable preview; the approved host decides the effective native composition. Add or amend Foundry guidance upstream only when reusable native semantics require it.

## 5. Implementation and qualification sequence

| Stage | Required proof (no additional permanent product feature implied) |
| --- | --- |
| 01 | Map the actual native routes, layout, composer controls and object actions to the constitution. Use the installed VICT components and action binding; record gaps and narrow amendments. Prove settings vs session vs next-operation scope, menus, responsive behavior and real Stop. A static initial native declaration is sufficient; do not build a dynamic extension resolver ahead of Stage 02. |
| 02 | Compose independent UI contributions with the extension lifecycle and exact release lock: an action-only extension and a genuine destination/view extension. Verify deterministic placement, no automatic sidebar promotion, compatible grouping and fallback, denied duplicate/invalid bindings and removal without loss of data or original session. |
| 03 | With Conversation unmounted, use a different primary surface to start, inspect and stop the same governed work. Mount an artifact view and typed interaction; prove local action scope, correct context/overflow, visible required decisions, keyboard focus, narrow layout and return to original session. |
| 04 | Build a decision-log contribution through Foundry, preview its actual native placement and action/permission diff, approve exact candidate, activate and use. Reject unauthorized prominence, binding or grants; exercise disable and rollback. |
| 05 | Exercise representative Q01–Q21 scenarios in disposable fixtures (voice, research, memory, projects/teams, external clients, canvas) to challenge shell roles and scale. Use approved real/synthetic dependencies as specified in the master; test large collections, crowding, scoped choices and unauthorized intents. Do not ship the fixture surfaces as permanent features. |
| 06 | Verify installed source/description, resolved native shell, settings, review flow, accessibility and restart/restore with actual owner use. No production readiness claim based only on mockups or tests. |

Cross-stage presentation acceptance and evidence are defined in [UI product experience](UI-PRODUCT-EXPERIENCE.md). No fixed numerical capacity limit follows from these UI roles. Technical protection limits, optional operating budgets and provider limits remain governed by their own runtime policies.
