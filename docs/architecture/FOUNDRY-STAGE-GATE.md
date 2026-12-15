# Tori's VICT Foundry stage gate

This is the external development method for **every Tori stage and product revision**, including corrections and the [revised Stage 04](../stages/04-standard-agent-foundation.md). The historical in-app Builder is deferred. It does not authorize a new stage, apply a release, or reopen the separate VICT App Map redesign.

## 1. Before writing feature code

Record a short Foundry brief in the stage spec or scoped change note. The implementer must be able to answer:

- **What will the owner do and see?** Describe the ordinary journey, the consequential failure, and which parts need real browser, real provider, real storage or real restart evidence. Simulations are useful but must be labeled.
- **Is this extension work?** Load the repo-owned Tori extension builder skill alongside pinned VICT Foundry before writing extension code. The Tori skill covers Tori's conventions and lifecycle; Foundry governs VICT. Record the two source revisions, use the native tools, and update the Tori skill and its checks alongside any changed guidance. See the [extension skill contract](MASTER-SPEC.md#tori-owned-extension-builder-skill).
- **What is actually installed?** Record the Tori base, selected release and occurrence, VICT source, and exact package set including the renderer and VICT-Mastra where relevant. Point to the matching lock and archive integrity. Use the VICT-maintained Foundry instructions applicable to those pins; check any installed skill copy against that source.
- **Where does the behavior live?** Start with installed description, briefing and trace as supported. Search the pinned UI catalog, stock specialist components and playbooks. Identify the stock component, modular YAML declaration, action/event/graph and authorization boundary that will govern the intended path. Use the supported Foundry authoring tools to build or alter the declaration where available, not just to check a hand-built replacement afterward. Record actual commands and the context they operate on.
- **What is missing?** If a required component, command, extension point or inspectable authority is missing, record the exact unsupported pin/export, what it blocks, where it belongs upstream, and its qualification test. Keep it off in the ordinary build. Continue unrelated work; do not silently substitute a private API, fork, custom control, direct handler call or second runtime. An intentionally host-owned or extension boundary is allowed only when narrowly justified and recorded, with its actual coverage and authority limits. Escalate changes to product behavior, data risk or release scope.

Use one row per meaningful action or trigger. Group ordinary cosmetic changes if they share the same path:

| Owner journey / trigger | Stock component or approved extension | Declaration and runtime action / graph | Trusted handler, provider or store | Refusal/recovery and evidence |
| --- | --- | --- | --- | --- |
| Stage 01 example: Save an edited first message | VICT Conversation and a supported inline editor seam | Declared version Save invokes the checked VICT action before native branching; the resulting reply uses the normal turn admission | Mastra owns native history through VICT-Mastra; Tori projects the active version | Browser Save and Previous/Next in one chat; unknown selection refused; exact original/revised replies; retry, Stop and restart; live reply separately verified |

The same table must distinguish a UI control from the authority that performs its effect. A VICT Send receipt cannot validate an undeclared edit, nor can a Delete button or documentation node prove the erasure route was actually authorized.

## 2. Build and verify one complete path before expanding

Use the approved modular declaration as the source of truth. A browser or HTTP adapter can translate and carry an intent; it must not acquire separate permission to mutate or run. Keep specialist logic in a typed registered adapter or handler, with actor/workspace/release checks at the trusted boundary. Keep native models and memory in Mastra via VICT-Mastra, and do not create a parallel store of transcripts or execution authority. Unsupported edges stay explicitly unobserved or opaque; do not draw missing links by hand.

First prove one end-to-end slice from source to actual result on a clean, exact installed preview. Keep receipts when the authority emits them. Verify meaningful refusal and recovery before expanding to the rest of the stage. The owner should not have to assemble fixtures or debug the test.

## 3. Review gate before closure

A separate reviewer starts from the exact proposed commit and package receipt. Require **both**:

1. **Product:** Exercise the ordinary entry point. See success and consequential failure in the actual UI, with desktop and narrow/keyboard checks where relevant. Prove recovery, stale/unauthorized refusal, one-time effects or rollback according to risk. Mark synthetic, installed, and live evidence distinctly.
2. **Foundry:** Check that authoring and runtime use the selected package/contract, follow the declared path to the actual domain effect, and reproduce the relevant trace and receipt without reading private data. Compare the safe installed description and source-derived App Map against the selected release. Show what is declared, what ran, and what cannot be observed. App Map structure does not prove browser behavior; browser appearance does not prove authorization.

Save the candidate SHA, package integrity, selected release, commands, sanitized observed results, open exceptions and reviewer verdict in stage evidence. Missing required proof means **held**, not passed, even if an isolated prototype works. Owner activation is a separate decision for the exact candidate.

## Upcoming stages: first Foundry proof

These are entry and evidence checks for the existing roadmap, not new features or permission to start. Each stage expands them into a short brief at kickoff.

| Stage | First real path to qualify before generalizing |
| --- | --- |
| 02: Extensions | Install and describe one declared extension end to end. Verify exact lock, source-backed installed bindings and use of native release/selection before proving two profiles, two workflows and two schedules together. Trace a real scheduled occurrence and deny a duplicate or an ungranted/stale binding. |
| 03: Interaction and workspace | Discover stock cards, panels and the task/run surface, or qualify the exact public extension seam. Trace one persisted question/answer or revisioned artifact from control to authorized state. Prove the replacement surface uses the same session and cannot access another workspace. |
| 04: Standard agent capability foundation | Complete the exact-version matrix, early provider corrections and dependency checks. Trace Scene Review with two agents and independently verify a fresh external contribution from ordinary Settings and agent assignment through declared native admission, actual invocation/receipt and revocation on the consolidated app. Record installed native, VICT and ordinary allowed and denied evidence for skills, MCP, Workspace/files, memory and providers. Use external Foundry/extension authoring; no in-app Builder. |
| 05: Everyday AI product capabilities (proposed) | Trace each approved daily-use journey through the installed Stage 04 native foundations. Use relevant architectural qualification scenarios; no parallel runner or extra grants. |
| 06: Product qualification | Reproduce the private install from exact packages on the target host. Walk owner setup and a resumed session in the current app, reconcile selected release/description with browser and receipts, and exercise export/restore on authorized isolated data. |
