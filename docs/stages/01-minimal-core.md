# Stage 01 · Minimal agent core

**Ready for implementation once the owner grants final Stage 00 acceptance.** Current authority is recorded in [STATE.md](../../STATE.md).

## Outcome

An owner opens a fresh Tori workspace, adds and controls permitted provider connections, and talks to a named agent. They can switch to a genuinely different model for the next turn, reopen the same session after restarting the host, and see the route and policy that each turn used. Two agents can also run at the same time in their own sessions in the same installed application. Stop is scoped to the selected run.

## Starting point and scope

1. Start from the owner-accepted Tori closure revision and the exact [VICT CF03 package source and pack basis](../evidence/00/README.md). Retain a working clean baseline for comparison.
2. Implement the neutral admission and provider seams A1/A2 and the two-profile part of A7 upstream in `radz2291/vict-02`. Use the supported native activation catalog, stream and effect paths. Qualify A3/A6 wherever the installed UI or scope boundary needs it. A7 allows two declared profiles under one selected release with zero workflows or schedules required.
3. Pack the exact VICT candidate and record its artifact digests and tool pins. Consume those packs from an isolated Tori checkout. Use the maintained VICT Foundry and the native modular declaration lane. Use stock VICT UI for the initial Conversation surface and Environment settings, with durable workspace and session identity outside the surface.
4. Keep the default first workspace simple. The qualification fixture makes a second named profile and private session available through the same installed release. Complete native workflow and schedule collections in Stage 02. Replacement UI, extension authoring and external agent entry belong to their roadmap stages.

The reference build is Linux x64 with Node 24.22.3 and npm 11.19.1. Select two permitted provider connections with different underlying models before the live checks. Record the route, canonical model identity and the evidence used to establish it. Credential values are supplied through owner settings into the server-side secret boundary. Live provider access is required for closure. Deterministic tests can proceed while access is pending.

## Acceptance

| ID | What the reviewer does | Expected result and evidence |
| --- | --- | --- |
| **01.1 · Native installed app** | Install the exact VICT candidate packs into a clean Tori consumer. Open the ordinary app and select two distinct declared agent profiles under one application release. | Native composer, mounted registry, current App Map and governed turn receipts agree on the release and profile IDs. No timer or dummy workflow is needed. Preserve package integrity, native tool evidence and the single-profile VICT regression. |
| **01.2 · Owner configuration** | Add, test, enable, rotate and disable connections in Environment. Choose an eligible provider, model, behavior mode and restrictive tool subset. | Settings persist through restart. No source edit, package change or restart is needed to change the next choice. Unsupported controls and stale choices are explained. Inspect sanitized receipt and credential-boundary evidence. |
| **01.3 · Two genuinely different live models** | Send a planning turn with one live route and model. Continue the same session with the second live route and a different concrete model. Restart and reopen. | Both real responses and the same VICT thread's permitted history remain available. Receipts record the actual provider dispatch, resolved model, mode, profile, activation and release. Supply a provider-reported model identity where available and the pinned adapter's verified route/model metadata. Two aliases or provider destinations serving the same model fail this criterion. |
| **01.4 · Overlapping isolated executions** | Run two different agent profiles in separate private sessions with disjoint synthetic context and capability fixtures. Prove deterministic overlap with a fixture that waits for both dispatches. Run the paired turns with the two permitted live models and capture their actual overlapping dispatch-to-terminal intervals. | Both agents run under one selected application release. Session/thread IDs, memory, tools, stream sequences, receipts and results remain independently scoped. Use opposite context markers and a denied cross-session access check. During an overlap, stop one run and let the other finish. Prove selective Stop deterministically, with settled or interrupted work readable after restart. Sequential execution fails the concurrency criterion. |
| **01.5 · Governed effects and recovery** | Invoke one permitted fixture tool, then request a forbidden mode or tool, stale activation and unavailable provider. Resend a request with the same key, reconnect and race a settings change against a running turn. | The permitted tool has an attributable VICT receipt. Denials happen before the prohibited dispatch. Duplicate send resolves to the admitted turn. The current run retains its exact binding and the next admission takes the new choice. Late output and already-started effects have truthful cancellation or reconciliation status. |
| **01.6 · Review and handoff** | Independently reproduce the required paths at the exact candidate with native browser, clean installation and live/fixture evidence marked. | Commit the proof with exact upstream and product source, archive integrity and any residual findings. Record the verdict and next authorized action in STATE and a Stage 01 closure record. |

Capture counts, scoped IDs, timestamps and redacted outcome summaries. Keep real prompts, provider keys and private provider payloads outside published evidence. A missing live pair or failed isolation check keeps the stage open. A simulated route can establish behavior under the fixture and cannot close a live criterion.

## Handoff boundary

One stage owner carries this slice through candidate, verification and bounded fixes. If the public VICT path needs an amendment, commit it upstream and test the packaged change from Tori. Keep product-specific scope in Tori. Submit the exact revisions and stop at Stage 01 review.
