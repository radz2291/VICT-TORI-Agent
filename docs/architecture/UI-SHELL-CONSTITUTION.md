# Tori — Shell & Interaction Constitution

**Version 1.0 · 7 December 2026 · Proposed cross-stage product specification for owner review**

Read with the [master specification](MASTER-SPEC.md), [UI product experience](UI-PRODUCT-EXPERIENCE.md) and [UI contribution contract](UI-CONTRIBUTION-CONTRACT.md). The master specification owns runtime, security and release semantics; this constitution governs presentation, placement and interaction. It does not authorize additional product functionality or alter the accepted Stage 00 baseline.

## 1. Purpose and governing principles

Tori is a personal working environment, not an administrative console. Its initial Conversation surface is replaceable. A future editor, canvas, project workspace or other surface may become the primary experience without changing the underlying work session, authority or execution contracts.

- **Scope before placement.** Determine what an action affects, how long its effect lasts and who owns the state before choosing a UI region.
- **Purpose before implementation.** Organize around the owner's work, not the names of packages, agents, plugins, tables, capabilities or services.
- **Progressive disclosure.** Make current work, its primary actions, status and necessary decisions clear. Reveal secondary actions and technical detail near their subject.
- **One semantic action, many presentations.** A toolbar, menu, keyboard shortcut or external surface invokes the same governed intent. Do not create parallel command implementations or contradictory setting paths.
- **Owner control is visible.** Never hide an active Stop, blocking approval, material failure, unresolved effect or other immediate decision behind an optional overflow menu. Show only authorized information; hiding UI is not authorization.
- **Stable orientation.** Installation, context switching, resize, restart and extension removal must not leave the owner lost or move an action to an unrelated scope.
- **Native foundation.** Use VICT's registered components, declarative composition and Foundry authoring. A documented gap may justify a generic VICT amendment; a custom shell framework or alternate effect path is not the default.

## 2. Scope and lifetime

Scope identifies what an action targets. Lifetime identifies how long a choice applies. A control's label, location, state and result must agree with both.

| Scope | Subject | Typical presentation | Examples (not a feature backlog) |
| --- | --- | --- | --- |
| Environment | Entire installation / owner configuration | Environment entry and settings pages | Provider connections, enabled extensions, theme defaults, backup, application inspection |
| Workspace | Durable work scope and its resources | Workspace selector/header, workspace settings, scoped navigation | Workspace grants, project collection, shared resources |
| Session / participant | Current work session or eligible agent in it | Session header, session object menu, agent settings | Rename session, choose participant, set session preference |
| Surface / selection | Active primary view or selected object | Main surface header, contextual inspector, local toolbar | Editor view settings, selected board shapes, chart selection |
| Operation | Next or current execution | Composer or task-local controls, activity status | Attach context, choose model, thinking effort, eligible tools, Send, Stop |
| Object | One addressable resource or revision | Object action row, labelled context menu | Copy reply, rename session, open artifact, export, archive, delete |

A target may appear in a collection, a detail view and an inspector. Each presentation must carry the same target identity and exact authorized action. A parent menu may navigate to a child's management screen, but must not silently apply an action to a broader scope.

### Effective choices and defaults

For a conversation submission the existing master rule remains: submitted choice > session preference > agent profile default, constrained by the current workspace, enabled provider/model and authority envelope. Environment/provider settings define availability, not the selected model for every agent. A changed default affects future admissions only; current runs retain their admitted binding, except legitimate revocation can narrow authority.

| Control location | Example meaning |
| --- | --- |
| Providers | Add/test/rotate/revoke/remove an eligible connection; manage available model IDs |
| Agent settings | Edit instructions and defaults, allowed choices and optional execution policies |
| Session header/settings | Choose a participant or persist a preference for that session |
| Composer | Effective choice for the next submission; optional explicit action to save as a default |
| Run detail | Read what actually ran, including admitted and observed model, behavior and outcome |

Show effective values and scope without forcing the owner to inspect receipts. Saving a default must be explicit. If a requested option is unavailable, preserve the draft, explain why and offer a valid resolution; never silently switch provider or expand tools.

## 3. Shell regions are roles, not immutable coordinates

```text
Environment / workspace orientation
├── Destination navigation ── active destination's collection
├── Primary surface ── surface or object context
│   ├── Task-local actions / composer ── next operation
│   └── Content and object actions
├── Optional contextual inspector / activity / decision
└── Environment management entry
```

| Region | Must govern | Must not become |
| --- | --- | --- |
| Global shell | Environment/workspace orientation, active destination, essential global status | A row of provider-specific or domain-specific controls |
| Navigation | Stable destinations and the selected destination's collection | A list of all installed extensions or capabilities |
| Header | Identity of current work, current participant/selection, actions concerning that context | A duplicate global settings toolbar |
| Primary surface | Where the owner performs the main task; can be replaced | A permanent chat container with all other work subordinate |
| Local action area | Inputs, decisions, configuration and primary action for the current task | Persistent global credential or installation management |
| Inspector / activity | Authorized details about selected content, runs, provenance and required decisions | A permanently expanded diagnostic dashboard |
| Settings | Persistent preferences and operational policy, grouped by actual owner responsibility | A catch-all destination for actions that should be available during work |

On narrow viewports these roles may become drawers, sheets or menus. The semantics, identity, action bindings, discoverability and focus behavior must survive the change. Empty extension slots consume no space. The shell can be expanded by approved declarations; it must not assume every workspace uses Conversation.

## 4. Navigation governance

A destination represents a distinct, recurring user activity or resource collection with its own navigable primary experience. A collection lists the relevant objects of the active destination, not every object in the app. A management entry navigates to persistent configuration. A command performs work; it is not automatically a destination.

Before adding a destination, demonstrate that the functionality needs a stable place to enter, browse or resume work and cannot reasonably inhabit an existing surface or collection. Give it a readable name, icon if useful, stable route/ID, scope and selected-state behavior. An extension can request a destination; an owner-approved shell composition decides whether it receives one. Neither installation nor a package name automatically earns navigation prominence.

Stage 01 has a session list (New session, recent sessions, current selection) and Environment. Avoid redundant destinations when there is only one primary surface. Future examples:

| Functionality | Default presentation | Why |
| --- | --- | --- |
| Research tool | Operation capability or contextual action | Supports a task; does not necessarily need an independent place |
| Projects | Destination + project collection if an actual recurring workflow exists | Navigate and resume different project work |
| Whiteboard | Artifact view or primary surface | The canvas itself is where work happens |
| Voice | Operation control and relevant provider configuration | Alternative interaction, not automatically a destination |
| Heartbeat | Scoped schedule settings and activity | A background behavior; no empty always-visible page |
| Memory | Context inspection and persistent management where implemented | Context ownership and retention rather than an obligatory tab |
| Extensions | Environment management | Install, configure and remove contributions, not the work itself |

Group, search, paginate or collapse large collections as needed without discarding accessible objects. Allow owner-authorized ordering or pinning when supported. Avoid arbitrary numerical ceilings on destinations, actions or records; manage density through hierarchy and progressive disclosure. Preserve current route/selection across normal reload and composition where still valid. If the current destination is removed or inaccessible, select a safe authorized fallback with an explanation; never delete the session or underlying data just because its view disappeared.

## 5. Action placement and menus

Use the following decision order for every visible control:

1. Identify the exact target, affected scope, persistence and consequence.
2. Determine whether this is navigation, configuration, primary task execution, secondary task action, object action, inspection or a blocking decision.
3. Place it in the nearest appropriate region and bind the native action/intent. Prefer an existing command and native component.
4. Determine prominence by task relevance, current urgency and impact, not by the extension's preferred visual size.
5. Choose what remains visible on narrow screens. Keep the same action ID; overflow is a presentation change, not a new action.
6. Test discoverability, keyboard/touch use, error/disabled states, and authorization independently of presentation.

| Presentation | Eligible contents |
| --- | --- |
| Primary visible action | The current task's main action; Send/Stop, save/submit or the required decision |
| Secondary local toolbar | Common contextual choices or actions needed during work |
| Contextual menu (ellipsis on an object, right-click where suitable) | Actions on exactly that item or explicit selection, e.g. Rename, Move, Export, Archive, Delete |
| Overflow menu (ellipsis on a toolbar) | Lower-priority actions of that toolbar or controls moved for available width |
| Inspector / disclosure | Read-only detail and related scoped actions, e.g. execution evidence, model identity, artifact revision |
| Environment settings | Durable configuration and policies, not task-local commands |

Context menus and overflow menus are distinct even if both use an ellipsis icon. Give every trigger an accessible name identifying the subject or toolbar. Do not use an unlabelled menu as a catch-all. Group related actions; avoid unnecessary submenu depth; destructive operations are clearly labelled and separated at the end. Confirmation, undo or recovery follows the existing governed effect policy. A context-only action must also have an accessible, discoverable route on keyboard and touch; hover is an enhancement, never the sole entry. Do not hide a needed action to achieve cosmetic simplicity.

Visibility means relevant to the current authorized context. Enablement means the action can be invoked now. An irrelevant or unauthorized contribution can be absent; an eligible but temporarily unavailable control may be disabled with a useful reason. Do not reveal protected targets through a disabled item. The host still enforces VICT authorization and revision checks on every intent, including attempts from keyboard, external clients or forged requests.

## 6. Operation and execution presentation

The composer is the first operation-local surface, not a permanent runtime boundary. Attachments supply authorized input; model selects eligible intelligence; thinking/mode controls configure supported processing; tools narrow the admitted capability set; Send/Stop submit or interrupt the selected run. A persistent provider credential, installation or permission grant is a management operation, not an ordinary composer toggle.

Keep these presentation channels distinct:

- Answer: streamed user-facing response and settled history.
- Reasoning: only the provider-approved content/summary and lifecycle specified by A9; live-only in Stage 01.
- Execution activity: observed lifecycle and status from VICT, not invented narration or hidden model reasoning.
- Tool calls: actual governed requests, decisions and outcomes.
- Required interaction/approval: explicit target and consequences, clearly distinguish ordinary questions from protected decisions.
- Errors and recovery: explain the real failure or uncertainty, preserve the owner's work and provide eligible next actions.

A run remains attributable after navigation or a different surface is mounted. Show an active or awaiting-decision status for authorized work outside the current surface through a reachable activity entry, without sending that run's content to another agent. Stop is visible in its task context while cancellation is possible and clearly identifies its target; independent runs must not share cancellation state.

## 7. Accessibility, responsiveness and quality

Use native VICT components and a consistent design language. Support keyboard navigation, visible focus, semantic labels, adequate contrast, reduced-motion preference, touch-friendly controls and reflow/zoom. Use [WCAG 2.2 AA](https://www.w3.org/TR/WCAG22/) as the accessibility target; record the checks performed rather than claim full conformance from an automated scan. Dialogs/drawers restore focus to their invoker. Status updates are announced without flooding assistive technology with each token. Long content wraps or uses a deliberate scroll region; protect access to primary controls and avoid clipping without imposing an arbitrary content cap.

No placeholder product surfaces, fake activity, fake actions, exposed developer scaffolding or hardcoded product demos in the ordinary application. Diagnostics are useful when requested, with safe data and clear provenance.

## 8. Continuity and enforcement

The [contribution contract](UI-CONTRIBUTION-CONTRACT.md) translates these rules into native declarations and enforceable checks. The [product experience specification](UI-PRODUCT-EXPERIENCE.md) defines the initial experience and stage-level evidence. A UI change should state its intended target/scope, chosen region, alternatives rejected, native components/bindings, expected states and review proof. Do this in proportion to the change; do not require a separate document for every ordinary button.

A self-authored candidate follows exactly the same constitution. Inspect the resolved placement, requested prominence, navigation, action bindings and permissions in the preview and owner review. Changing the constitution is a recorded owner decision, not an extension setting.

## References and rationale

These references inform the principles, not a requirement to copy their visual appearance or implement their full feature sets.

- [Visual Studio Code — Contribution Points](https://code.visualstudio.com/api/references/contribution-points) and [when clause contexts](https://code.visualstudio.com/api/references/when-clause-contexts): separate commands, placement, contextual availability and grouping.
- [Apple HIG — Context menus](https://developer.apple.com/design/human-interface-guidelines/context-menus) and [Menus](https://developer.apple.com/design/human-interface-guidelines/menus): context-relevant commands and predictable disclosure.
- [WCAG 2.2](https://www.w3.org/TR/WCAG22/): accessibility requirements for real interactions.
