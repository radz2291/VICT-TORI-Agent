# Stage 01 implementation checkpoint

Status: **in progress; no Stage 01 pass yet**.

## Exact framework and local data

- GitHub Tori baseline: `0f28173e343e9305efdf477c85e54bcad55c082b` (Stage 00 closure).
- VICT candidate: `c74be1da1c9ae1ea4c8af57d021c9e9653fed06b`, based on `4bfac02691539cb9f02aef3b7753a1030e99b2cf`.
- Auditable native packages: [artifact manifest](vict-packs.json). The package lock expects the matching archives under the ignored `.local-vict/` directory. Source-only copies of the VICT monorepo, other installed releases, and registry versions with the same version string are not substitutes.
- Node `24.22.3`, npm `11.19.1`; Linux reference package build and separate Windows development check. Never copy provider credentials, host vault keys, local databases, or real messages into the repository.

## Current evidence boundary

The app-owned workspace/session mapping, owner-side settings, protected credential vault, and Tori-to-VICT admission adapter have synthetic Node tests. The host binds an authenticated actor's session and exact selected native assembly before any model execution. The browser consumes a projection, not credentials or provider settings internals.

The installed-profile fixture checks the native Foundry composite and selected release evidence, not an actual browser conversation. It does not qualify live providers, native effect teardown, provider-approved reasoning capture, or browser cancellation.

## Qualification still required

Connect the ordinary browser surface to the selected host. Prove persisted history and provider/model switching, two independently scoped overlapping runs, one real tool path and selective Stop, restart, strict reasoning display eligibility and transcript/log/privacy fences, legacy stream compatibility, and independent review on the exact install. Leave pending gates open rather than upgrading fixture tests to live evidence.
