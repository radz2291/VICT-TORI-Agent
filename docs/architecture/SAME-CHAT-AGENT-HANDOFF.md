# Same-chat agent handoff

**Product direction accepted 9 December 2026. A bounded opt-in candidate is available; independent verification and legacy migration remain pending.** This narrows the manual-handoff portion of [Q03](MASTER-SPEC.md#9-extensibility-qualification-matrix). It supersedes the proposal to keep one agent per conversation as the end-user behavior. It does not change Stage 01 closure or authorize a production activation.

## What the owner sees

1. Open a conversation and talk to Tori. The sidebar picks conversations and their history, not agents. New chats start with Tori by default.
2. In the current conversation, open the header's **Agent** picker and select **Reviewer**. The current chat, visible history, scroll position and unsent draft stay. The header now says **Agent: Reviewer** (the next responder). Selection does not send a message or call a provider.
3. Send "Review the plan above." Reviewer receives the authorized conversation context and replies as **Reviewer** using its own applied instructions. Existing replies still show **Tori**. Select **Tori** again to continue in the same chat.
4. **Settings → Agents → Tori / Reviewer** is where the owner edits each agent's instructions. Save keeps a draft; Apply updates only the named agent for future turns across its chats. Reset explicitly restores that profile's built-in instructions. The composer keeps the model choice for this conversation until changed; it is separate from the responder and the workspace default.

The selected agent is a saved preference for this conversation, not a global setting or a one-turn override. It stays selected across reopen and restart. Do not switch an in-flight run: finish it or Stop first. Switching agents retains the saved chat model if it is still eligible. If it is unavailable, Ask the owner to pick a new model or **Use workspace default** rather than silently falling back. Changing the chat model preserves other chats and the workspace default. Do not silently reroute an unavailable selection or send history to a new destination just by changing agents. Keep the draft when Send is blocked.

## Build contract

- Keep the conversation and transcript identities stable. Store the preferred responder separately from immutable per-turn agent and execution identity. Server-validate the selected agent against the mounted release and conversation membership before admitting a VICT turn. Stale or foreign choices fail before dispatch, including concurrent changes from another tab.
- Separate the shared, user-visible transcript from any agent's private memory, reasoning, tools, and provider-specific continuation handles. Use the existing supported VICT/Mastra paths for admission, execution and allowed context; prove installed support at this boundary before wiring the UI. Do not mutate the old profile binding or concatenate private histories as a shortcut.
- Store applied prompt revision and reply attribution against the admitted agent. Reopening, replaying or switching does not rewrite previous authors or rescope an in-flight run. Old per-agent chats keep their identity and transcript. Do not infer uncertain historical authorship or silently copy the legacy shared override into every agent; preserve it as a recoverable draft for explicit assignment.
- Start with two installed profiles and manual, sequential routing. No agent-to-agent delegation, group replies, scheduled execution or new privileges. Use stock VICT controls and the existing governed Stop path.

## Acceptance on the exact candidate

- In the browser, send in one chat as Tori → Reviewer → Tori, with three truthful reply labels and one conversation ID. Reviewer must accurately use a detail from the visible Tori exchange. Verify the draft survives switching and the final transcript, author labels and selected agent survive restart.
- Edit and apply distinguishable instructions to Reviewer; check behavior and recorded revision for Reviewer and unchanged behavior/revision for Tori. Check saved draft versus applied and explicit reset.
- Check denial of unauthorized agent/model, stale selection, and context from another chat or either agent's private state. Check no background send on selection, no mid-run reassignment, no late output after Stop, and no duplicate send on retry.
- Check that installed VICT source, runtime admission and the inspected app agree. Use deterministic providers for privacy and failure proofs; distinguish those from any live provider verification.

## Baseline observed

At local UI candidate `8d4413c`, the session record has one profile ID, the workspace Agent picker finds the first session for a profile, and admission resolves the profile from that session. Settings applies one workspace-level instruction revision. Those behaviors prove neither shared conversation admission nor private context separation. Keep the current preview unchanged until the new boundary and product journey are both verified.

## Candidate handoff

See [the exact installed and browser evidence](../evidence/05/same-chat-handoff.md). The safe rollout starts with an isolated shared workspace. The old preview and all legacy conversations remain untouched.
