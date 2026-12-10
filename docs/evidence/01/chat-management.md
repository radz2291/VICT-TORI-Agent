# Chat lifecycle slice (Forest)

The owner manages whole chat threads, not messages. Each active sidebar row keeps its normal open action and has a separately labeled menu. Rename keeps the same ID and updates the sidebar and heading. Archive removes the thread from active navigation, preserves transcript/responder/model and selects another open thread if necessary. Archived chats appear in a focused list and can be restored. Mobile uses the existing Chats navigation plus a current-thread actions control. No destructive Delete control is available in this slice.

Authority: closed same-origin owner workspace ingress -> installed CF03 native action on current release -> declared workspace chat write resource -> actor-owned SQLite chat metadata. Each write carries a chat metadata revision; stale/replayed requests cannot apply a second write. No archive or rename while the exact chat is starting/running. No archived transcript reads or turns through the normal runtime until restore. These writes do not change provider, memory, transcript, or run data.

## Delete held

The installed native application host rejects mutations with effect irreversible at publication. The runtime exports a separate ConversationDeletionCoordinator and Mastra exports a coordinated memory deletion/fencing port. That pair covers an explicitly composed domain resource plus Mastra, not Tori's current local native binding, confirmation grant, per-thread runtime/control retention, or an attested all-layer purge. The installed agent control stores do not expose per-chat erasure of native turn/admission/replay data. A future change requires a named owner-bound confirmation on an exact archived user-created chat; persistent erase intent and startup fencing/recovery; a native governed irreversible action or approved integration into the sanctioned coordinator; and a storage authority that explicitly erases/redacts transcript and content-bearing operational data, while documenting any mandatory non-content receipts retained. Do not claim deletion from hiding or unlinking the row.
## Verified on MyTingkap

- Installed-runtime and owner HTTP tests: valid actions, denial for unauthenticated access, wrong origin, foreign ID, supplied actor, malformed input, Delete, stale and duplicate writes, archive during a live synthetic turn, and late Send after archive. Restart then Restore retained the same chat ID, title, native transcript, responder and selected model. No live credentials or providers.
- Production Svelte build passed. Disposable Chromium on loopback, external DNS and HTTPS disabled, independently exercised the real desktop New chat, menu → Rename, menu → Archive, Archived chats → Restore, and opening the restored chat. The 390px check verified current-chat and archived controls with no horizontal overflow. Four screenshots are under var/chat-review/pass-2/. These are a synthetic browser run, not evidence from Radzi's active workspace.

## Combined Forest and native Settings preview

The same selected release mounts chat lifecycle and native instruction draft Save. A single VICT dispatcher routes typed writes to separate domain adapters by exact declared resource; it does not accept unregistered mutations. The authenticated installed Inspector matches Rename, Archive and Restore to their checked YAML and native write edges on the same release and generation as native draft Save. It does not observe the browser, and does not claim the Svelte sidebar menu events themselves are declarative. User-flow proof separately comes from the rendered browser.

Desktop and 390px screenshots of the combined disposable workspace are under var/chat-review/pass-1/. Reproducible synthetic launch from this worktree in PowerShell:

    & $env:CODEX_TASK_WORKSPACE_NODE node_modules/vite/bin/vite.js build --outDir var/browser-build
    & $env:CODEX_TASK_WORKSPACE_NODE --experimental-strip-types scripts/preview-shared-conversation.ts --synthetic-shared-conversation

Open the one-time local URL printed by the second command on MyTingkap. It opens a new disposable workspace on every launch with simulated replies, never the signed-in workspace. Do not share its bootstrap secret.
