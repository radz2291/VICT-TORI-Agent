# Stage 01 owner review: saved Thinking and one scrollbar

The guarded owner-local VICT/Mastra review kept the existing signed-in ChatGPT connection and added the owner-approved GLM development configuration through native provider Settings. No provisioning hook or credential is in this change. No production release, upstream publication, Stage 02, push or merge.

- ChatGPT plan `gpt-6.2-sol` and Z.AI Coding Plan `glm-5.3-flash` each produced live Thinking and a finished response in the same workspace, on separate test chats so their diagnostics could be checked independently. A separate GLM run was stopped while active.
- After a full process restart, the same workspace exposed both choices and opened exactly one populated diagnostic on each completed reply. GLM is native provider-display text; ChatGPT is the provider's display-approved summary only. The browser does not replay an in-progress stream.
- Actual browser: at 1280px during a long live GLM stream, the only overflowing chat scroll surface was the VICT conversation feed and its right edge equalled the viewport's. At the reported 651 × 827 viewport, the feed remained edge-aligned and the composer visible. The installed UI bundle was built from the pinned package with the recorded stock transcript hook patch.
- The isolated verification script `test/host/owner-thinking-diagnostics.proof.mts` covers two approved fragments in order; authenticated per-reply reads; exclusion from ordinary history, transcript and outbound next-turn input; a new chat with no old diagnostics; encrypted storage; and closing/reopening the host. Thirteen existing summary, reasoning transport and rendering tests plus the fresh guarded owner-local launch proof passed.
- Durable diagnostics are encrypted in Tori's owner workspace database, keyed to the exact versioned reply/turn and tied to chat deletion by foreign key. Mastra still owns provider decoding and execution; the VICT sideband and v1 are unchanged. Older replies were not backfilled. A full new Foundry or Stage 01 closure run was not claimed.

Built from the local review branch; VICT framework changes are not published with this Tori preview.
