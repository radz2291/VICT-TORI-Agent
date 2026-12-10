# Stage 01 dependency bundle

The GitHub source of Tori Stage 01 is reproducible from this repository. Use Node 24.22.3 and npm 11.19.1, then run:

```sh
npm ci
npm run build
npm run test:stage01
npm run verify:stage01-lifecycle
node scripts/preview-disposable-branch-tree.mts --fresh-owner-local var/browser-build
```

The launcher creates a guarded, empty local workspace. Follow its one-time local bootstrap and set up the desired provider under Settings. The archive bundle contains packages only, not real provider settings, credentials, tokens, chat history, or a generated workspace. It does not require or authorize a deployment.

[manifest.json](manifest.json) records the provenance digest of each tested base archive, the exact bundled archive integrity, and the limited VICT files overlaid from the tested candidate. The package lock points to these exact bundled bytes. VICT recovery source: `d74cb149`; see [ordered trace evidence](../../docs/evidence/01/owner-review-ordered-trace.md) for the combined candidate. Tori's VICT packages include the notices of the upstream UI projects; their source is maintained in [radz2291/vict-02](https://github.com/radz2291/vict-02).

The Mastra core, LibSQL, memory and schema-compat archives are the Stage 01 builds of the [Mastra project](https://github.com/mastra-ai/mastra) under [Apache 2.0](Apache-2.0.txt), not substitutions from the public npm versions of the same name. This bundle retains their package notices and includes the Apache license in Mastra core. Runed retains its upstream MIT license. These are pinned development/review artifacts; no npm registry publication is implied.
