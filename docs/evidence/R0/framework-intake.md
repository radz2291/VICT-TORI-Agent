# R0 framework intake for Tori

The accepted Tori base is `774cb6d450dc18925ce76427e289c49d07be0798`. This records the framework intake for the [merged Tori R0 baseline](https://github.com/radz2291/VICT-TORI-Agent/commit/1fe2086ebd1426fd89f1648661b2c0244b06958d). It was source integration, not owner workspace migration, npm publication, deployment, or Stage 04 Builder activation. The earlier Windows R04 walkthrough on a different dependency set remains historical. See [closure and post-merge review](closure.md) for later exact-build tests, evidence limits and rollback.

| Item | Exact identity |
| --- | --- |
| Maintained VICT registration and frozen replay instructions | `69fe05b84f03ceeb038df54e47dc30ebb43ecee2`, tree `c1439f27516e79d58c629f14660a03a65859667f`, `profiles/tori-alpha/` ([maintained source](https://github.com/radz2291/vict-02/tree/69fe05b84f03ceeb038df54e47dc30ebb43ecee2/profiles/tori-alpha)) |
| Replayed alpha seed and tree | `3ab4301a25fce578337e6ebce9edd02d0fcca590` / `fb1d71c2f0fba5862fe7d375447ce4bd7b71e8e8` |
| Projected build commit and tree | `efb28f27f6553b95346e11a9abb0eb4f3f41a673` / `48d293e4d1d649e0bcc769b380da22e6e8739d0e` |
| Frozen alpha lock SHA-256 | `a75955e40c7590cf5e48e137cce422b0ea6722bb381318a23a817582bc85fa3c` |
| Release identity | `0.4.0-r0.alpha.3ab4301a` |
| [Framework pack receipt](../../../vendor/r0/framework-package-receipt.json) | 14 locally built packages; normalized member digest `f363702b6ada1d0a9870d599e1032e9f27878fb4327d7ce17426cf4e5e2d92f0`; receipt SHA-256 `5787c4a48104f556bf608b93acc63b90f767a3333b3e8bbce7683c924a756fc8` |
| [Active Tori format-3 manifest](../../../vendor/r0/manifest.json) | 18 local archives plus one official npm registry package; installed binding `sha256:61d3951bb3b2deba45b594539e9b7943ac9937bc5721737a6c1fea14b28b9be6` |
| Tori lock SHA-256 | `5dab21b35f5006f3552ad25a31c98241cb2cfcc477ff86cac75ec4e1eabce162` |

These are separate stable and alpha profiles. Tori does not adopt the stable Hosted graph or release npm packages. The exact alpha checkout installed 548 packages cleanly and compiled/packed the 14 framework packages with Node 24.22.3 and npm 11.19.1. The separate app installed 408 packages with npm scripts disabled. Its verifier bound all 2,555 installed official Core files and confirmed that the six audited owners resolve the same flat installed Core. Core comes directly from the npm registry, is not rebuilt or redistributed in the Tori tree, and must match the exact URL and integrity in the app lock and manifest. [Third-party notices and source pointers](third-party-notices/README.md) identify the local inputs. The [Memory source and reproducible packaging record](memory-source-provenance/README.md) is separate from runtime and includes only reviewed, checksum-listed source/provenance text.

The inactive pre-R0 Stage 01 non-registry Core archive was removed from this tree. Its historical manifest remains evidence only; published Git history was not rewritten. The Stage 01/02 legacy preparation and historical pin checks refuse this active tree rather than restore or substitute the retired archive. The active verifier continues to validate the registry lock and physical install without needing network access at runtime.

## Verify and open an isolated local candidate

Use Node 24.22.3 and npm 11.19.1: `npm ci --ignore-scripts`, `npm run verify:r0-packages`, `npm run build`, and `npm run test:stage01`. Launch with `npm run start:local -- <absolute settings file>`. The only accepted settings fields are `workspaceDirectory`, `assetsDirectory`, and `vaultKeyFile`. Supply a fresh isolated workspace, built local assets, and an operator-controlled protected local vault key. Do not point this candidate at the current signed-in workspace.

The local launcher offers a one-use loopback browser handoff. Qualification used a fresh fictional workspace with no connected provider, 317 Setup routes, replay refusal, and built JS/CSS served byte-for-byte by the real local launcher. Keep bootstrap links out of committed evidence. This proves the ordinary loopback startup and asset path, not live account sign-in, live provider responses, graphical Windows review, or eligibility for production deployment.

On this exact dependency lock and runtime source, the clean replay passed 52 tests: 19 Stage 01, 1 isolated tool-revocation epoch, and 32 focused host/registry cases, with no skips or failures. The focused replay included native model switching and overlap recovery; approved, revoked, and rejected Thinking; long input/output across a cold reopen; ordinary Scene Review tool admission on a synthetic GLM wire; Stage 02 scheduled effect recovery; Stage 03 approvals and the historical RC1 refusal; and official Core provenance refusal cases. Test-only fixtures supplied any provider data; no live service or signed-in user state was used. Permanent deletion remains unavailable in the ordinary profile.
