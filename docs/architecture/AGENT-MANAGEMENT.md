# Tori agent management

Owner approved 9 December 2026. Ready to implement as a bounded follow-up to the same-chat candidate d2437fc. This does not reopen Stage 01, advance the general extension roadmap, trigger a deployment, or modify a signed-in workspace.

## Owner experience

Settings > Agents lists active profiles and an Archived section. New agent asks for name and instructions; Save creates an active, chat-only profile. It appears in the existing chat-header picker. Selecting it keeps the conversation, visible history, draft and per-chat model. It follows its own instructions, with no extra tools, schedules, workflows or private memory. Existing built-in instruction editing continues to work without exposing built-in profiles to archive or deletion. Names and instructions of custom agents are editable. Saving a name updates future replies, not the author label on old replies; applying a new instruction revision affects future turns only. Tori remains the built-in default.

Archive removes a custom agent from selection, keeps its editable profile, and allows Restore of the same identity. A chat with an archived or deleted responder stays readable and prompts the owner to explicitly select another agent; it preserves the draft and model and never silently dispatches as Tori.

Only an archived custom agent can be permanently deleted. The named confirmation explains that the profile and its instructions are removed, cannot be restored in Tori, and past chats/reply labels stay. Deletion touches neither chats nor provider credentials. It must actually remove editable profile fields and saved/applied instruction content (including agent-specific revisions in locally managed active stores), not merely hide a record. Keep only non-runnable attribution and receipt metadata needed by history: stable ID, historical author label and non-content revision references. Existing exports/backups and quoted chat messages are not rewritten. Do not reuse a deleted identity. No historical agent replies are deleted by these actions.

### Agent details

Agents uses the Models & providers navigation pattern: a quiet row with name, type, status and a chevron. Opening a row replaces the list with that agent's detail inside Settings. The detail contains the existing instruction editor and only the actions that apply to that profile. Back to agents returns to the list and restores focus. If instructions have unsaved edits, Back asks to keep editing or explicitly discard the unsaved text. Saved drafts are not discarded. Switching Settings tabs or returning to chat leaves the detail and unsaved text intact for the current app session.

## Authority and state

Reuse the installed VICT/Mastra chain for admission, execution and receipts. Database records are owner-managed product configuration, never browser-supplied activations, implied permissions or an alternate executor. Resolve custom profiles through a proven supported, chat-only native activation path and bind the exact profile and applied instruction revisions at admission. Scope each operation to authenticated owner and workspace. Guard version conflicts, mutations during admitted runs, repeated commands and restart. Deletion must not remove evidence or code needed to verify historical replies. Do not add broader permissions or revive archived/deleted profiles for retry or recovery. If current VICT cannot represent custom activation or preserve attribution without retaining instruction content, prove and isolate the smallest supported framework seam rather than bypassing it. Leave existing pins/preview unchanged outside the isolated candidate.

## Acceptance

- Real compiled browser: create a distinct custom agent; select it in a live local preview chat, keep the history and selected model, and observe an attributed reply using its own instructions. Rename and edit instructions; assert future behavior/label changes and old reply labels stay unchanged.
- Archive, observe unavailable selection without silent dispatch, restore and use the same identity, re-archive, confirm and delete. Verify the editable profile and instructions are gone after restart while old chats, labels and receipts remain. Same-name recreation gets a new ID.
- Verify cancel is non-destructive; active and built-in profiles cannot be permanently deleted; deny foreign, stale, in-flight and deleted-agent operations without dispatch; verify no tool escalation, data leaks, or duplicate execution.
- Run clean installed build, canonical declaration check, native host tests and full regressions; capture desktop and compact browser evidence. Use disposable local data and clearly labeled simulated models. No real deletion, live-provider requests, legacy migration, push, or deployment as part of this task.
