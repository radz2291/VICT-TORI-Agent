# Start here: Stage 04 Git handoff

**Source is handed off; Stage 04 remains on hold.** Clone these branches to continue when the owner resumes work. Do not push to main, merge PR #18, use a live provider, or run against an owner's profile.

| Repository | Branch | What it contains |
| --- | --- | --- |
| [VICT-TORI-Agent](https://github.com/radz2291/VICT-TORI-Agent/tree/codex/stage04-source-handoff) | `codex/stage04-source-handoff` | First-party app implementation and tests projected from the private `d9cc749` candidate, the pinned dependency manifest and receipt, and the separate [unfinished source lanes](04-pickup/README.md). This is not the original commit identity. |
| [vict-02](https://github.com/radz2291/vict-02/tree/codex/tori-stage04-source-handoff) | `codex/tori-stage04-source-handoff` | [Commit `a5e9778`](https://github.com/radz2291/vict-02/commit/a5e97783c4a8b5842af19232bc6fd0fcce8bc295) has the **exact** reviewed `d50b737` source tree `738c2e3d338673e7cd29912cc51072c67e3e2703`. It forks from `db69c9a`, not current VICT main. Do not replace or merge current main indiscriminately. |

The [blocker report](04-blocker-handoff.md) records verified results and the five release gates. The [migration pickup files](04-pickup/migration/exact-inputs/README.md) include retained descriptors and standalone fixture source, not release authority.

## Tori method and VICT references

Read the [operator and development method](04-method-and-references.md) before using the branches: both pinned skills, native ownership, exact repository entry points, project standards and the 04A–04G pickup map.

## Exact build remains blocked

The application lock expects 17 local inputs. Fourteen are the first-party VICT packages built together from the matching VICT tree; the mapping and expected hashes are in Tori's [framework package receipt](../../vendor/r0/framework-package-receipt.json) and [manifest](../../vendor/r0/manifest.json). Use the recorded package version `0.4.0-r0.alpha.35d00e18`, Node 24.24.0 and npm 11.21.3. Ordinary public dependencies such as Mastra Core 1.88.0 and the pinned MCP/schema dependencies must come from their official registries and match the lock. Inherited Runed is already present in the Tori public base; verify it against the lock before using it.

The matching **guarded Memory and LibSQL** inputs, `mastra-memory-1.43.0-r0.mcp.0` and `mastra-libsql-1.34.0-r0.mcp.0`, are not supplied or reproducible from these Git branches. The older R0 source recipe is not their equivalent. Their approved source/provenance is the first exact-build blocker for the agent taking over. Do not download a private handoff package, substitute stock registry versions, bypass integrity checks, or claim a fresh clone is a passing build. Neither repository's main branch was changed by this handoff.

The signed protected-write witness was a disposable Linux result; no standalone retained implementation of that signing witness is offered as production code. The scoped read/CSV and publication fixtures are in the pickup folder. A normal reviewer enrollment and receipt-only owner-facing approval surface remain work, not an inherited completed feature.
