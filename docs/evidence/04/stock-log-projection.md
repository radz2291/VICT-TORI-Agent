# Stage 4 stock saved-record projection

Bounded supplemental TORIS4-006 proof on the integration base
`664c2439ec2a6e8182813f272fcf123b83bf3055`. It composes the installed,
pinned VICT form from TORIS4-012 with the public `List` and `Button` exports
from `@victframework/ui-svelte` 0.4.0-rc.1. No special-case Film Practice Log
routes, alternate renderer, catalog edits, or dependencies.

- Exact selected native-form contribution, current activation/occurrence and
  authenticated workspace/session are required. An optional trusted adapter
  `nativeForm.readProjection({activation,sessionId,cursor?})` must authorize its
  own scoped read; the host rechecks session, generation and activation after
  the adapter returns. No browser-supplied workspace, actor, or grant.
- The adapter provides text columns, rows, cursor, optional declared grouping
  column and optional labelled server-computed summary (for example an
  authoritative count or next experiment). Browser renders stock List by group
  and stock Button for cursor navigation, never computes global domain totals,
  builds HTML, runs arbitrary extension UI, or obtains raw broker identifiers.
  A cursor chooses a page but does not confer read authority. Extraneous query
  parameters, malformed or repeated cursors, undeclared output fields,
  duplicate row IDs and invalid continuation are refused. No accepted row
  values are truncated. Cursor URL size <=2048 characters is a transport
  boundary, not a limit on record count or text.
- Successful form receipts refresh the visible records. Switching surface,
  session or activation aborts old fetches; stale responses are ignored.
  Passive DocumentHost permissions, native action settings, and installation
  selection behavior are unchanged.

## Reproduction and scope

```sh
npm ci
npm run build
node --disable-warning=ExperimentalWarning --test test/browser/stage04-form-proof-inspection.mts test/host/stage03-second-ui-extension.test.mts
python test/browser/stage04-record-projection.py --assets var/browser-build --chromium /path/to/chromium
```

Actual Chromium 131.0.6778.0 (same hash-verified pinned package as TORIS4-011),
1200×820 and 390×780: normal Settings approval opens the installed form; stock
form writes two fictional notes; stock List updates from empty to the saved
dates; next/previous reveal respective complete records. Unauthenticated GET
401, malformed/duplicate cursors and caller workspace override 404. Disable
refuses the previous page (404); re-enable advances epoch and refuses that
same URL (409), while the authorized view still sees both saved notes.
The 390 px workspace has no document horizontal overflow or JS page error.

This fixture verifies native installed form and stock read transport only.
Generated package admission, the production broker's list and scoped summaries,
live model use, and integrated Film Practice Log UX remain separate gates.
