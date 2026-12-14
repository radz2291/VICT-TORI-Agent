# Stage 02 protected candidate package pins

This local candidate updates the existing release set with exact SDK,
Application and Scaffolder archives, plus the guarded VICT–Mastra tool completion overlay. All other archive bytes are the merged Stage 01 pins. Do not substitute current VICT main for the audited source line.

- `manifest.json` and the npm lock select each archive by SHA-512.
- `overlay-receipt.json` records the exact upstream Stage 02 source commit,
  its working Stage 01 source checkpoint, and changed members.
- `vict-cf03-stage01-checkpoint.patch` records the earlier source changes for
  these packages against VICT CF03 `4bfac02691539cb9f02aef3b7753a1030e99b2cf`.
  The actual merged Stage 01 distribution also has behavior not present in
  that source checkpoint. Preserve its original package bytes as overlay inputs.
- `vict-stage02-native-source.patch` records the native composition/schedule
  source, tests, Foundry reference revisions and overlay packing script.
- [Guarded Mastra overlay](mastra-source/README.md) records the source checkpoint, exact base/parity changes and the byte-reproducible packing recipe.
- `application-*-dist.patch` records targeted merges preserving the exact
  installed Stage 01 chat/version and owner-command seams. The full upstream
  Application package must not be swapped in place of this overlay.

The source candidates were built in isolated VICT checkouts. To audit changes
from the public CF03 base, apply the source checkpoint patch then the Stage 02
patch in disposable source copies, building baseline and candidate SDK /
Application / Scaffolder (and whatever their checkout’s build prerequisite
graph calls for). The pinned overlay recipe was executed from the exact source
commits in the receipt; a rebuild from the replay patches is source-recovery
guidance, not an assertion of a second byte-reproduction test. The directly
reproducible consumer uses the archived bytes below.

```sh
node scripts/verify-stage02-package-pins.mjs vendor/stage02/manifest.json package-lock.json
npm ci
npm run build
node scripts/verify-stage02-composer.mjs candidate
node --disable-warning=ExperimentalWarning --test test/host/stage02-product-integration.proof.mts
python scripts/verify-stage02-browser.py
```

The browser script requires Python Playwright and Chromium. The preview is
explicitly generated/no-network. Network installation may fetch the exact
public dependencies listed in the npm lock. No live provider use, production
release, or migration of the guarded Stage 01 datastore is authorized.

### Guarded Windows SQLite compaction

The cumulative Stage 04 Windows archive candidate uses the [guarded store overlay receipt](../stage04/windows-guarded-store-receipt.json). It extends the [governed Skills receipt](../stage04/governed-skills-receipt.json) without changing the Skills files or dependencies. The VICT overlay configures Mastra LibSQL's public `localPragmas.mmapSize` to zero for the guarded tree mode on Windows. Other store modes keep their original settings. The VICT Foundry source remains CF03. [Reproduction and installed proof](../../docs/evidence/04/guarded-cumulative-follow-up.md)
