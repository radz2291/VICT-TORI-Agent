# Scheduled Job Check · TORIS2-007

This local package checks the selected workspace's authorized scheduled-job metadata. It never sees chats, provider credentials, tool outputs, or job results. No model, auto-retry, claim, or notification write is owned by this package.

## Install and wire through VICT

- Use the checked Stage 2 package and VICT registry. The host loads `extension.yaml` with `loadExtensionPackage`, supplies its trusted implementation digest to `scheduledJobCheckBindings`, then resolves and compiles `declaration/check.yaml`. No import is taken from the manifest. The YAML module was authored using installed `@victframework/scaffolder/composite.addModule` against the exact Stage 2 candidate; it passed native compile before being copied from the isolated scratch declaration.
- Binding: `tori.scheduled-job-check.run` → `tori.scheduled-job-check.workflow@1` → `tori.scheduled-job-check.inspect@1`. Exact public traits and contracts are exported by `capability.ts`; input is `tori.scheduled-job-check.input@1`, output is `tori.scheduled-job-check.result@1`. No delegated agent is bound on this graph.
- The declared schedule is `tori.scheduled-job-check.schedule@1`: 08:35 MYT = 00:35 UTC, phase 2100 on the native 86400-second fixed interval. The native clock producer `tori.scheduled-job-check.local-clock@1` requires `tori.scheduled-job-check.tick`; the workflow capability separately requires `tori.scheduled-job-check.execute`. Stage 2 uses the existing 15-second native admission window; this is not an execution timeout. The package does not backfill.
- Bind `createScheduledJobCheckCapability({readWorkspaceOccurrences})` to a **host-authorized, single-workspace metadata reader** under the selected release and workspace grant `workspace.schedule-status.read:tori.scheduled-job-check`. The reader is called with no arguments; do not read scope, records, schedule IDs or date range from a tool or browser payload. The host chooses the observed windows and filters rows with its durable journal and grants. Manual input is `{}`. The native trusted runner may also supply the exact four-field occurrence tuple; scope is never carried in either input. Manifests only request permission.
- Bind selection, edit/pause, and activity to the existing host and VICT receipts. This package does not manage installation or introduce a second state authority.

## Result and behavior

Returns `{status, coverage, issues}`. `quiet` means no confirmed alert in the evidence it was given, not “all jobs succeeded.” Unknown policy sets coverage to `partial`; explicit pause, completed run, open window, and upcoming occurrence do not alert. It reports an enabled missed occurrence, an observed `not-completed` run with run ID (not mislabeled as failed), a native confirmed refusal before dispatch, and a claimed occurrence whose completion remains unconfirmed. A completed run does not imply its external effect succeeded.

Each alert has a stable JSON key `[scheduleId,scheduledAt]`; group or update existing Activity rows by **workspace + key** so repeated reads or status changes don't notify twice. Duplicate identical evidence within a read is coalesced; contradictory evidence for the same occurrence is refused. Existing receipts are never replayed or erased. Job Check ignores its own schedule to avoid reporting its own in-flight claim.

## Qualification and limits

`node --disable-warning=ExperimentalWarning --test test/extensions/scheduled-job-check.test.mts`

The local package proof uses the exact installed composite compiler, native workflow runtime, and durable SQLite schedule journal with generated data. It checks the 08:35 MYT grammar, honest statuses, closed input, denied run before reading, tenant-bound metadata, exact observed receipt ID, and stable alerts. No browser, production, owner-data, continuous-clock, or whole-app claim is made by this package proof. No new output, run, or history limits are introduced; the host's metadata query owns its coverage policy.
