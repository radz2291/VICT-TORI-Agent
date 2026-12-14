# Builder field-name rejection in owner review

## Observed and scoped correction · 14 December 2026 MYT

In the cumulative executable `605bfca674c29c24ec0758201ab279f5f64c5f9f`, the failed owner turn recorded three Builder requests and three failures with `VICT_TOOL_FAILED`. Read-only inspection matched only those tool-call IDs. The exact Builder parser refused all three briefs with `BUILDER_BRIEF_INVALID`. The first two contained three field names outside the naming rule; the third contained two. All three reached the argument contract, and the worker database contained zero Builder preparation commits or handoffs. The provider delivered the tool calls successfully. No owner text, arguments, credentials or full trace is retained here.

The descriptive tool schema exposed the field key as an unconstrained string. The authoritative parser requires a lowercase initial letter followed by letters and digits. The synthetic proof had supplied compliant keys from the start. It missed the behavior when the model supplied a name outside that rule and received a generic rejection.

| Trigger | Declared contract and tool | Owner result and evidence |
| --- | --- | --- |
| Ask in ordinary chat to build a log | The current VICT–Mastra Builder tool publishes its existing naming pattern. Invalid field names are refused with a declared field path and a fixed repair hint through the pinned VICT input-feedback hook. | A synthetic stream first emits an invalid name, receives only the safe field path and hint, then emits a corrected brief. The invalid attempt reaches neither the approval control nor the broker. |
| Review corrected preparation and preview | Existing VICT owner preparation decision and native Builder worker carry the corrected typed brief into the selected release. | Confirm exactly one corrected candidate, open the stock Try form and verify disposable Save/history. The explicit installation decision remains separate. |

Use the Tori extension-builder skill at the baseline above and App Foundry CF03 `4bfac02691539cb9f02aef3b7753a1030e99b2cf`, with the unchanged 19 archive receipt `sha256:cc6fa2e07cd9a608fd0501a4c5e7f49b207aeb4b6f3594eaa9468d2e6187bd4d`. Leave the owner workspace and turn as observed. The correction uses the pinned public capability input policy and existing chat, approval and trial paths.

The separate field-contract commit is `49564bf4edc7a6b4b0010f7a5c817d72f77f58f5`. It publishes the current slug and field-name rules and returns only the declared field path, a safe rule and a fixed hint. On executable `a22963d42c446a5e5e9f17e3c8862149e8d15429`, the compiled Windows review verified the first malformed tool call returned the naming hint without echoing the rejected value. The broker and staging store both had zero candidates at the rejection boundary. A scripted corrected call in the same turn went through the existing explicit Prepare decision and produced a real candidate for Try. [Cumulative qualification](native-builder-skill.md)
