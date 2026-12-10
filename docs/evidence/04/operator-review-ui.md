# Stage 4 owner review in Settings

The **Built extension review** card is in **Settings → Extensions**, separate from the existing Enable/Disable and legacy extension review. It is shown only when the authenticated server provides a pending review or a status/error needs attention. It shows the exact candidate ID/revision and content fingerprint, current release/selection and proposed release, review expiration, granted access, configuration diff, and data transition. It uses the stock VICT Button and quiet Tori settings styles. Open Settings normally or use its Refresh button after preparing a candidate in chat.

The browser posts only `{id,hash}` for the exact review clicked. It never supplies grant, actor, target, expiry or release authority. Click is explicit, duplicate concurrent submission is guarded, and the server rechecks authenticated approval, native selection and exact reviewed content. A stale response refreshes the review with no automatic retry; the originally refused fingerprint is not offered for approval again in that view. Successful mount, historical receipt (no current change) and a selected release whose mount failed are distinct outcomes. An uncertain result doesn't silently retry. Status takes keyboard focus after the request settles.

## Verified on a disposable fixture

From Node 24.22.3, with the pinned package set and Chromium 131.0.6778.0 (test-only @sparticuz/chromium 131.0.1 executable SHA-256 `3b8ba7e7ed7d10820b3c721047ed31c285b7d62f239bd074665bf501903464e6`):

```sh
npm ci
npm run build
python test/host/stage04-operator-review-ui.py --chromium <installed-test-executable>
```

Passed in Chromium at 390×820 through the actual built Tori Settings, same-origin cookie bootstrap, `bindStage04OwnerReview`, installed native VICT ControlPlane and a throwaway SQLite database. Verified visible evidence/access/config/data; no horizontal viewport overflow; initial selection unchanged before click; keyboard activation and exactly ID/hash sent; changed authority causes 409 with focus on feedback, no repeated approval affordance and no selection; refreshed review needs a new click and commits exactly one occurrence; historical result cannot mount/reselect; selected-unavailable says not running and offers no duplicate approval. Native selection history was checked independently of the browser labels.

The standalone test uses a fixture candidate and a fixed native clock. On the initial baseline, re-preparing an identical release with a fresh wall clock exposed a release immutability collision; this is tracked by 007, not worked around in the UI or product. The fixture does not replace generated-package/product testing. Rerun on the exact composed product bootstrap that registers a real Stage 4 review port and prove actual generation, installed behavior and rollback separately. No user workspace, real provider, or actual owner's approval was used.
