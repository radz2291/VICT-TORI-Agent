# Stage 01: integrated inline message versioning review

Runtime candidate: f7d509a634569428182b394d1db9bd524dbc17ee, isolated on top of integrated Tori 97ca00cd49952641c6df67cc17f8a1b0ab52e16f. This supplements the historical host-only review.

## Exact dependency chain

- Official Mastra source: b9b60659af4e5cef82aeef23595d02e299299b2d. Pinned package archives and checksums: VICT review 286776234fa8403922596b095b69438054d22f53. Upstream-ready first-message/recovery source: 3636dbc7fd54e137f9cf0db7e0a889c7504c487a. Scratch native runtime patch SHA256: BF1C4D28BC0240A35F6C093274A8ED1945B3BD16BBC47773A74FD7A76F435385.
- VICT native adapter source patch SHA256: 97C152FBD7467CDC1880689C74EB1E7771ED4E7156AA36D1F9E7AD698AA3BA46. Use its reviewed assembler, clean-base dependency lock, and exact compiled review package. Do not apply it to an active install.
- Stock Transcript optional-render patch SHA256: 5D625E709658CF078177689965B3C930ED6C3787C5AC6D43D42111FA24F3E3A5. In a disposable install only, apply inline-stock-transcript-review.patch with git apply --unidiff-zero from the root of the copied installed @victframework/ui-ai-svelte package. This is an unreleased source seam; no default UI behavior changes without the optional supplied context.

## Replay on Node 24.22.3

1. Compile ordinary Tori client assets: node node_modules/vite/bin/vite.js build.
2. Run direct host test: node --experimental-strip-types --test test/host/inline-native-version-review.test.mts.
3. Launch disposable synthetic review: node --experimental-strip-types scripts/preview-inline-native-review.ts --synthetic-inline-review. Pass its one-use bootstrap URL privately as the positional argument to node test/host/inline-native-version-http.node.mjs, or open it directly in the internal browser, not both on the same one-use URL.
4. Explicit approved development review only: use the same launcher with --approved-development-glm-inline-review. It creates a fresh store and restricts the normal VICT connection/mode to mastra-api:zai-coding-plan / glm-5.3-flash. Configure through the normal Environment UI or provide TORI_REVIEW_DEV_KEY_FILE privately to the local process. Do not use owner data or include any credential or bootstrap in evidence.

Synthetic direct + HTTP proofs passed. Independent review on stock browser surface verified: pencil action, inline Cancel/Save, unchanged original response during editing, first Save refusal retains draft and original response, exact retry opens 2 / 2, arrows restore each full path in one sidebar chat, nested edit shows two control sets, and reload retains selection. Navigation does not invoke a model. A qualified native recovery preserves intent and history across local restart. The patch does not alter retention/delete behavior on active or legacy stores; this opt-in store fences unsupported maintenance instead of purging inherited messages.

Not a release: the published stable packages lack the exact native first-message/recovery contract, and the review relies on the unpublished native and optional transcript seams. No live owner baseline/lock update, deployment, provider credential disclosure, or existing data migration. Real provider verification is tracked separately by the parent reviewer.
