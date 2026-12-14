# Stage 01 archive-only evidence

The historical manifest is retained for provenance, not as an installation recipe. The old locally assembled `mastra-core-1.88.0-alpha.10.tgz` has been removed from this active source tree; it was not the official npm registry artifact with the same nominal version. Do not restore or substitute that archive. Published history is unchanged.

For the active checkout, use the root dependency lock, `npm ci`, `npm run verify:r0-packages` and `npm run test:stage01`. The active lock resolves Core from the official registry and pins its integrity.
