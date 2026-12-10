# Built-in extension controls · Foundry brief

Base: Tori `3e329c672e0342bb9b7f9cff0197f7a75c94192b`; 19 archives, package digest `sha256:cc6fa2e07cd9a608fd0501a4c5e7f49b207aeb4b6f3594eaa9468d2e6187bd4d`. Use VICT App Foundry from CF03 `4bfac02691539cb9f02aef3b7753a1030e99b2cf`, plus the pinned Stage 2 overlays. This is Tori host management, not a new extension or a platform skill audit.

| Owner journey | UI ownership | Trust boundary | Evidence |
| --- | --- | --- | --- |
| Open a compact Extensions row | Existing Tori Settings host outlet, stock VICT controls, Agents list-to-detail pattern | Read selected VICT release and its known packages | Desktop and narrow/keyboard |
| Disable or re-enable an installed extension | One common host affordance | Persistent owner policy can restrict an already-selected extension. It cannot install, expand a grant, or select a release. Native dispatcher and capability scopes recheck policy; same selected package and occurrence. | Manual, chat and clock refusal; durable reopen; restore only already-approved access |
| Pause schedule | Existing native declared trigger and journal | Preserve owner schedule preference separately from extension-wide disable | Pause survives disable/re-enable; no catch-up for disabled occurrences |
| Install, upgrade, remove | Existing exact candidate and stock buttons | Existing VICT ChangeSet and owner approval; package feature code unchanged | Prior lifecycle and rejection regression |

This does not introduce a new VICT declaration or runtime. The existing typed host Settings seam is intentionally host-owned. Installed source inspection can show the mounted declaration and selected release; it cannot prove dynamic owner policy outcomes, which require application and runtime evidence. No App Map view redesign, owner activation, deployment, or live provider evidence.

## Verification

Pending exact-candidate tests and separate Foundry verdict.
