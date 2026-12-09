# Agent management: bounded local candidate

Builds on the approved same-chat preview, not on a live workspace. The dependency lock and all installed VICT archive integrities are unchanged from the same-chat candidate, including Mastra e0b8c0e48fe1dbb0d551e162a90a29cc3d5d7011. See [archive provenance](../05/same-chat-handoff.md). No App Map contribution, framework change, migration, release or deployment is claimed.

## What Tori and VICT own

Tori's authenticated workspace owns the user-editable profile, draft and applied instruction revisions. VICT's actual installed immutable assembly supplies a declared, tool-free built-in chat activation as the authority ceiling. The host resolves the owner-selected custom identity through the installed AgentProfileRegistry; the native turn binding and Mastra transcript identities carry the derived custom profile version and activation, not the built-in's authorship. The host does not add a static mount or App Map entry. It will not prepare or dispatch an archived or deleted selection. Each start locks the selected profile across admission and settlement; overlapping starts in other chats can still use it. A SQLite process lease prevents a second opt-in local host opening the same workspace and reconciling an active turn. Restart leaves the owner in this same workspace, without reactivating interrupted agents or fabricating receipts.

Names are frozen as custom author metadata for real admitted executions and checked against the settled VICT/Mastra actor, thread and receipt before rendering shared history. Existing built-in transcript handling stays compatible. All variants are chat-only: no added tools, schedules, workflows, private recall or provider fallback. The composer model remains per chat.

Archive is reversible with the same identity. Permanent deletion requires a matching, named confirmation on an archived custom only; cancel does not send a command. Revision checks refuse stale edits and archive/restore/delete commands. An opaque creation request ID deduplicates retries, even after deletion. Deletion removes the editable row and all Tori-managed saved/applied instruction text in a single secure-delete SQLite transaction. The store retains only the deleted ID, opaque command deduplication and non-runnable historical author and version metadata. No backup, export, message already quoting instructions, provider-side copies or filesystem snapshots are changed or claimed securely erased.

## Reproduce

Use Node 24.22.3 and npm 11.19.1. Copy the exact locked, locally supplied VICT archives into their lock paths. Install using `npm ci --offline --ignore-scripts`. In the candidate root:

    node node_modules/vite/bin/vite.js build --outDir var/browser-build
    node --experimental-strip-types scripts/verify-conversation-declaration.mts node_modules/@victframework/ui-ai-svelte/dist/authoring/conversation-metadata.js
    node --experimental-strip-types --test test/host/agent-management.test.mts test/host/same-chat-agent-handoff.test.mts
    node --experimental-strip-types scripts/preview-shared-conversation.ts --synthetic-shared-conversation

The preview creates its own disposable workspace and opens via a one-use, loopback-only bootstrap. Do not share the bootstrap link. ChatGPT plan sign-in is disabled in this preview. Its no-network models can demonstrate profile-specific behavior: use “Review the user-visible plan.” to review an earlier notebook plan, then apply “Answer with a checklist.” and ask another question.

## Evidence and scope

The installed targeted test uses actually mounted native Send and Stop, observed underlying deterministic provider prompts, exact VICT receipt lookups and SQLite inspection. It checks same thread/model, distinct old and new authors, independent instruction Apply, absent private drafts in the model, no tools, busy/stale/foreign/invalid denial, duplicates, archive/restore, deletion of all instruction rows, and preserved history/receipt/choice after host restart. The test scans files in the disposable workspace for UTF-8 and UTF-16 canaries after closing it. No live provider, real data, or existing workspace was used.

Browser evidence is from the compiled app on disposable desktop and compact viewports, not mocked screenshots: created a custom agent, reviewed prior visible chat, renamed it and applied a different instruction, kept historical labels and model, archived with an unsent draft, cancelled destructive confirmation, restored the same ID, deleted, and created a new ID with the same name. Also exercised unauthorized and cross-origin requests. See the local review receipts accompanying this branch for exact pins and screenshot locations.
