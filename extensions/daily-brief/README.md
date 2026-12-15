# Daily Brief · Stage 02 example package

**Starts unselected and disabled.** Daily Brief produces a short review of approved task/run metadata for the previous 24 hours. It does not access chat transcripts, write tasks, retry jobs, or send messages outside Tori. It has no credential slots, provider defaults, separate timer, or model SDK.

| Entry | VICT action | Input and authority |
| --- | --- | --- |
| Settings → Run now | `tori.daily-brief.run@1` | Empty object. The host resolves owner and selected workspace from its existing trusted binding. |
| Eligible chat tool | Same action | Empty object, registered by the host only while eligible; the prompt does not grant it. |
| Trusted local clock | Same action | Exact native occurrence metadata and separately granted `tori.daily-brief.tick`. Never accept an occurrence through a manual surface. |

The action invokes `tori.daily-brief.workflow@1` with the declared `tori@1` profile and `tori.daily-brief.summarize@1` capability. The registered capability requires `tori.daily-brief.execute`. The extension manifest requests only `workspace.activity.read:tori.daily-brief`. This request does not confer access. The host supplies the exact approved release, scope and VICT–Mastra route at dispatch. Retain native run receipts in the shared Activity lane, not in an extension store.

The native 86,400-second schedule uses a 1,800-second phase (00:30 UTC / 08:30 Asia/Kuching) and the first qualification's 15-second admission window. The installed controller supplies the current trusted tick and handles durable admission, duplicates, pause, missed and settlement. Configuration declares the one supported wall time and zone; don't expose an independent form control that changes timing without creating and selecting an exact new checked VICT declaration. This is not a timezone recurrence engine.

## Host integration

Import `DAILY_BRIEF`, `dailyBriefChatTool`, `dailyBriefInput`, `dailyBriefOutput`, and `createDailyBriefCapability` from `daily-brief.ts`. The registry pins the capability's implementation SHA-256 from the actual source/installed adapter bytes and exact contract refs. See the manifest and YAML for the immutable identities. The app resolves and compiles the same packaged YAML; it does not rebuild a shadow definition.

`openAuthorizedScope({runId, request, signal?})` is trusted host output. Resolve it from the actual admitted native occurrence or same-release authenticated manual intent, then ensure the connection is eligible for the declared profile. A syntactically valid scheduled payload is not authorization. The host must guard scoped reads and model calls independently against current authority at their own effect boundary. The capability checks current scope before and after the read and generation. It refuses mixed-workspace, malformed, or outside-window data as an entire operation rather than returning a partial or leaking content. The window is (since, through], measured against trusted time for manual and the verified native scheduled time for clock. The projected model payload drops workspace IDs and allows only task/run kind, label, status and timestamp. Supply only explicitly approved labels as data, no raw transcript, credentials, or tool grants. Use the host-owned VICT–Mastra facade, not a provider SDK call. Empty data returns a local truthful empty result without using a model; stopped/failed model or scope outcomes must not produce a fake brief.

`dailyBriefOutput` returns `{status,brief,activityCount,since,through,scheduledAt?}`. The browser may display it through shared installed components once the candidate is selected; it must not invoke this adapter or infer a completed receipt from the shape.

## Historical Stage 02 Foundry evidence

The original candidate base was `2b1ecf7f286761b407781c86bbd183c416408c95`; its then-installed kit comprised the 19 files pinned by the Stage 02 manifest and lock at that revision. The package-set digest verified as `sha256:01b6ef8e31959f760b3fe6d68bc6303c8c59526cf4e3fd30c22a90b2ddd945fe`. The repo-maintained VICT Foundry references were read at upstream candidate `74147c3cd4a771ea4b1c102ba6a82d97b1092d8b` lineage (use the exact Stage 02 packed manifest to select the installed APIs).

Authored the module with the installed public `addModule` instrument in a disposable copy of Tori's base declaration, then ran `checked` against the same exact input/output/capability refs. The attempt with revisionless workflow or trigger purpose keys was refused before write; versioned purpose keys passed and preserved both original agent-profile files. Only the tool-produced module is retained here. The package test reloads it by digest through the installed application compiler and verifies source, selections, phase, exact registered capability, and runtime refusal without the capability grant.

The Stage 02 command `node scripts/verify-stage02-package-pins.mjs vendor/stage02/manifest.json package-lock.json` is historical. It does not verify today's R0 install; do not restore the retired overlay to run it.

## Verify against the active R0 kit

From the repository root:

```sh
npm ci --ignore-scripts
npm run verify:r0-packages
node --disable-warning=ExperimentalWarning --test extensions/daily-brief/test/daily-brief.test.ts
```

The package tests use generated workspace rows and a model-facade test double, with real installed VICT compiler/graph execution and native clock tick proposal. They do not prove the actual browser, selected production connection, shared Activity integration, restart, or a live model. Those remain integration/reviewer evidence on TORIS2-001.
