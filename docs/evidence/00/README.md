# Stage 00 evidence

This record covers the framework baseline and the closure candidate. The accepted [Mastra–VICT investigation](../../architecture/MASTRA-VICT-INVESTIGATION.md) is preserved byte for byte with SHA-256 `1f1d8dab0c8e816cb87b1815023ed14abe2c47de012f0172093cbd3c2140a52e`. Its comparisons with historical application code are archival. Tori uses the fresh repository and package lineage below.

## Exact upstream and package lineage

| Input | Value |
| --- | --- |
| VICT source | [radz2291/vict-02 at 4bfac02691539cb9f02aef3b7753a1030e99b2cf](https://github.com/radz2291/vict-02/tree/4bfac02691539cb9f02aef3b7753a1030e99b2cf), resolved from `codex/cf03-stage-06`. |
| Build lane | Node 24.22.3 and npm 11.19.1 on Linux. Exact local VICT packs in the retained lock. The [integrity record](probes/vict-package-integrity.json) names the eight packages, local filenames, version strings and SHA-512 of the tested archives. |
| Mastra | Core 1.64.0, memory 1.28.2, libSQL 1.22.3 and VICT adapter observability pin 1.17.5. Optional tested MCP 1.17.3 and OpenAI Voice 0.13.1. [Fixture dependencies and resolution](probes/package-lock.json) |
| Foundry | [Pinned maintained source](https://github.com/radz2291/vict-02/tree/4bfac02691539cb9f02aef3b7753a1030e99b2cf/.agents/skills/vict-app-foundry) and [instrument scope and closure](https://github.com/radz2291/vict-02/blob/4bfac02691539cb9f02aef3b7753a1030e99b2cf/docs/architecture/CF03-STAGE-05-CLOSURE.md). Its fixtures qualify specific paths. Tori will qualify them through its installed product in Stages 01–04 as applicable. |

The pack bytes were verified against all eight recorded integrities before the 7 December rerun. Build the packs from the pinned source following the [original probe instructions](probes/README.md). Copy the probe files to a disposable directory before installing them. The tarballs and installed dependencies are generated on the verifier's machine.

## Checks and results

| Check | Reproduction and observed result |
| --- | --- |
| Mastra and VICT installed fixture set | In the packed consumer, run `MASTRA_TELEMETRY_DISABLED=1 npm test`. **7 passed, 0 failed, 0 skipped** on 7 December. Route and voice requests were intercepted with synthetic inputs. The original broader regression counts and comparison notes are in [the retained results](probes/probe-results.txt). |
| Stock composer and second contributions | From the Tori root after preparing the pinned VICT workspace and building its prerequisites, run `node docs/evidence/00/composite-limit.mjs /path/to/vict-cf03`. The unmodified VICT fixture composed with one agent, workflow and schedule. Adding a separate module with one further agent, workflow or schedule produced the respective singleton diagnostic. The script operates on temporary copies. [Composer source](https://github.com/radz2291/vict-02/blob/4bfac02691539cb9f02aef3b7753a1030e99b2cf/packages/scaffolder/src/composite.ts#L414) |
| Native mount boundary | Source inspection at the same pin found a requirement for exactly one mounted workflow and one schedule, plus singular workflow-agent and activation bindings. The stock fixture consumes its first workflow. A7 therefore requires installed runtime proof after any compiler change. [Native assembly](https://github.com/radz2291/vict-02/blob/4bfac02691539cb9f02aef3b7753a1030e99b2cf/packages/application/src/native-application-assembly.ts#L150) · [Fixture host](https://github.com/radz2291/vict-02/blob/4bfac02691539cb9f02aef3b7753a1030e99b2cf/examples/cf03-shift-desk/host.ts#L74) |

The original native route tests used the same underlying model on both services. The 7 December rerun covered those same synthetic fixtures. The new Tori runtime, permitted live distinct models, isolated concurrent product sessions, multi-contribution host, both integration directions and Tori's Foundry authoring loop have their own later acceptance gates.
