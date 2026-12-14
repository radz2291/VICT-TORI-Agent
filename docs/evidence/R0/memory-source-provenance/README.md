# Memory .r0.4 source and build provenance

Reviewable text for the private, exact package @mastra/memory@1.43.0-alpha.7.r0.4. Target compressed SHA-256: ec9c4df43a94660eab556b6b2469922b49b0826133f947c4e2b388fcb6e8b3a4. This is source/build provenance, not a package release or a redistribution determination. The companion contains no Core or registry archive, EE source, package runtime/declarations, private repack recipe, npm cache, customer data, or credentials. Lock files below are scoped local build references, not changes to the VICT/Tori application lock or canonical seed.

## Reviewed delta and inputs

Exactly four paths in recipe/memory-only.patch are applied to pinned Mastra source b9b60659af4e5cef82aeef23595d02e299299b2d:

- packages/memory/src/branching/core-compat.ts: Memory-owned extended fork input and public branch metadata; neither modify nor augment Core's type aliases.
- packages/memory/src/branching/lineage.ts: explicit exclusive tuple bounds, accepted stored metadata, and sanitized public lineage.
- packages/memory/src/branching/query.ts: use the same inclusive-by-default/exclusive boundary for query, ownership and reachable chronology.
- packages/memory/src/index.ts: guarded native creation and admission, deterministic replay identity, refusal on mismatch, and branch-prefix mutation boundaries.

Reviewed additions and deletions have no credentials, private checkout paths, EE paths, or unrelated package modifications. The exact registry Core peer is @mastra/core@1.88.0-alpha.10, drawn directly from the rights-holder npm origin with pinned SHA-512, never built, patched, vendored, included as a package payload, or moved through a public CI cache/artifact by this recipe. Exact immutable schema is @mastra/schema-compat@1.4.3-alpha.0. Official published Memory is a verified manifest input only. The final manifest retains ordinary published runtime ranges, including Zod ^4.6.7, with exact qualification selection 4.6.7. The one explicit ordinary declaration dependency is @types/json-schema@7.0.15, required by the emitted legacy v4 JSONSchema7 import. See receipts/official-inputs.json for URLs and SHA/SRI pins and receipts/final-package-manifest.json for what actually packed. The historical publish-manifest receipt uses an intermediate version label; it was not released and is not a hydration input.

Original notices reside in the pinned [Mastra source license](https://raw.githubusercontent.com/mastra-ai/mastra/b9b60659af4e5cef82aeef23595d02e299299b2d/LICENSE.md); see [full Apache 2.0 text](https://www.apache.org/licenses/LICENSE-2.0.txt). Maintain file-level modification notices and the separate reviewed dependency-notice inventory for an actual distribution. This packet does not authorize distribution of a mixed-license Core binary or any third-party archive.

## Reproducing the private archive

Use Linux Node 24.24.0, npm 11.21.3 for the historical pack. Require original npm integrity; if a hash is wrong, stop. In a disposable root containing these files:

1. Stage public source, preserving original line endings. Example:

   ```sh
   curl -fLsS https://codeload.github.com/mastra-ai/mastra/tar.gz/b9b60659af4e5cef82aeef23595d02e299299b2d |
     tar -xz -C src --strip-components=1 \
       mastra-b9b60659af4e5cef82aeef23595d02e299299b2d/packages/memory \
       mastra-b9b60659af4e5cef82aeef23595d02e299299b2d/packages/_vendored/{ai_v4,ai_v5,ai_v6,ai_v7,oidc-stub.ts} \
       mastra-b9b60659af4e5cef82aeef23595d02e299299b2d/{pnpm-lock.yaml,LICENSE.md,package.json,tsconfig.json,tsconfig.build.json,tsconfig.node.json}
   (cd src; git apply --check ../recipe/memory-only.patch; git apply ../recipe/memory-only.patch)
   echo '50a3d1f9dce76a1838399985432bbc5aa2eb53c7f00173034c7d7302cd1aed70  src/pnpm-lock.yaml' | sha256sum -c -
   ```

   Create src first; the example uses Bash brace expansion. Do not stage Core source. Download official Memory 1.43.0-alpha.7 only as official-memory.tgz, verify the reference SHA before materialization.

2. Resolve toolchain and official peers with `npm ci --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org/` in toolchain/ and peers/ separately. All resolved lock URLs and SRI were audited as registry-only. Make isolated installed YAML 2.9.1 (SRI in official-inputs.json) available at both src/node_modules/yaml and recipe/node_modules/yaml. Obtain nominally Vitest 5.1.0 from the pinned public lock; stage its exact declaration/peer deck outside the workspace and supply its package path as R03_VITEST_PACKAGE. The build consumes the types-builder 0.0.128 upstream [source folder](https://github.com/mastra-ai/mastra/tree/b9b60659af4e5cef82aeef23595d02e299299b2d/packages/_types-builder), with the coordinated declaration helper's exact files verified by receipts/types-builder-sha256.txt (stock LibSQL build tool copy, not a dependency on its runtime archive). Stage that tool view in types-builder/ and link its node_modules to the scoped toolchain node_modules. The packet references rather than redistributes this helper. Do not substitute a new tool revision.

3. From root with the resolved paths:

   ```sh
   export R03_TOOLCHAIN_ROOT="$PWD/toolchain" R03_OFFICIAL_PEERS="$PWD/peers/node_modules"
   export R03_VITEST_PACKAGE=/absolute/path/to/verified/vitest
   (cd src
     node ../recipe/materialize-memory-release-manifest.mjs packages/memory ../official-memory.tgz pnpm-lock.yaml ../manifest-receipt.json
     node ../recipe/prepare-memory-runtime.mjs)
   node r0.4/apply-published-types.mjs "$PWD"
   bash prepare-build.sh
   VICT_CANONICAL_APACHE_LICENSE=/absolute/path/to/full/Apache-2.0.txt node r0.4/pack-private.mjs
   mkdir packed
   npm pack --ignore-scripts --pack-destination packed ./src/packages/memory
   echo 'ec9c4df43a94660eab556b6b2469922b49b0826133f947c4e2b388fcb6e8b3a4  packed/mastra-memory-1.43.0-alpha.7.r0.4.tgz' | sha256sum -c -
   ```

   The canonical Apache text hash is checked by the pack script. The pnpm dependency preparer validates 62 exact identities/integrities and generates a disposable local linking map. Upstream wrappers v4–v7, ESM/CJS and declaration hooks run under original tsdown configs with an equivalent TSX loader invocation on Linux. Do not include the transient npm/runtime material in public source or a release.

4. The archive's historical patchSHA256 field records the original opaque digest before path filtering; the source projection verifies its own distinct Memory-only patch hash. The companion pack script preserves that audited historical field for byte matching, rather than asserting the restricted projection has the same hash or requiring any excluded files. The other two in-archive source receipts are independently recomputed.

## Evidence and limits

Two original Linux full builds and the later source restore yielded identical exact compressed package. The sanitized source projection's patch passed reverse-apply against the exact built source; the sanitized pack staging was tested without rebuilding, producing exact package.json, R0-PROVENANCE.json, NOTICE.md, LICENSE, LICENSE.md and the dependency notice index. The complete sanitized recipe was not independently cold-run as part of this docs-only work; still enforce the final hash and do not substitute bytes or claim cross-platform determinism.

Exact prior package-level evidence: clean npm installation with official Core direct from registry, 25 exports, matched ESM/CJS hooks/processors and native file-backed guarded branch replay. Structural v4 JSONSchema7 parameter and result compatibility, no new dependency declaration diagnostics against the accepted baseline (1,388 each without skipping dependency declarations), and negative fork type checks passed. This does not claim the full dependency declaration graph is clean, full VICT/Tori CI passed, product release/owner acceptance, or permission to publish. Any code, packaging or closure change requires separate evidence.
