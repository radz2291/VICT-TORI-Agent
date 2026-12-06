# Stage 00 · Architecture and framework alignment

**Closed · 7 December 2026 (MYT) · verified with non-blocking observations**

The owner accepted the initial architecture subject to five amendments, then added the native reasoning requirement for Stage 01. This candidate records the six changes in the official [Tori repository](https://github.com/radz2291/VICT-TORI-Agent). The review branch is `codex/tori-stage-00-closure`, based on the initial README commit `0574e6a0d73bb0cbd9049e36df6c42144997d3a5`. Accepted source reviewed: [`bfbc58d`](https://github.com/radz2291/VICT-TORI-Agent/commit/bfbc58dbef18efce1f8437e69c60a279faf52cae).

## Amendment trace

| Owner requirement | Design disposition | Acceptance obligation |
| --- | --- | --- |
| 1. Multiple native contributions in one release | A7 covers the composer, installed host, release, registries and dispatch. The baseline rejects each second entry. | Two distinct profiles share one app in Stage 01. Stage 02 proves two profiles, workflows and schedules coexisting and running under one selected release. [Composition contract](../architecture/MASTER-SPEC.md#multiple-contributions-in-one-release) |
| 2. Foundry drives self-evolution | The build extension invokes the six native instruments over their qualified boundaries. Authority stays with the VICT Operator flow. | Stage 04 records native evidence for Briefing, Trace, Scaffold, Playbooks, Operator and Healer against the actual Tori candidate. [Foundry change loop](../architecture/MASTER-SPEC.md#foundry-instruments-in-the-change-loop) |
| 3. Conversation is a replaceable workspace surface | Work-session identity, typed intents and authorized projections survive a surface change. | Stage 03 starts, inspects and stops a run from the task form with Conversation unmounted, then reopens the session from Conversation. [Workspace contract](../architecture/MASTER-SPEC.md#5-workspace-interactions-and-artifacts) |
| 4. External integration works in both directions | Separate contracts and grants for outbound operations and inbound authorized agent invocation. | Stage 05 exercises Q19 and Q21 through the installed native boundary. An inbound caller receives only its own authorized results. [Integration contracts](../architecture/MASTER-SPEC.md#external-integration-in-both-directions) |
| 5. Stage 01 proves distinct models and concurrency | Two genuine model identities, owner-managed live connections and concurrent isolated runs are required. | Stage 01 records same-session switching and restart, concurrent dispatch, scoped context and tools, and independent Stop. [Stage 01 acceptance](01-minimal-core.md#acceptance) |
| 6. Native reasoning streaming | A9 maps Mastra's provider-approved reasoning and summary chunks through a negotiated VICT stream and the existing Reasoning component. | Stage 01 demonstrates incremental text and Stop in a real browser on a supported model and independently verifies privacy and v1 compatibility. [Native reasoning contract](../architecture/MASTER-SPEC.md#native-reasoning-streaming) · [Stage 01 acceptance](01-minimal-core.md#acceptance) |

## Closure evidence

- The [accepted investigation](../architecture/MASTRA-VICT-INVESTIGATION.md) and its original [probe bundle](../evidence/00/probes/README.md) are preserved. The earlier candidate references retain their historical scope. The new app starts from the exact CF03 VICT baseline and its own declarations.
- The [Stage 00 evidence](../evidence/00/README.md) records an exact installed rerun of the seven synthetic probes and separate reproductions of the three native composer refusals. It identifies the VICT mount and Foundry source and records the observed native Mastra reasoning lifecycle and the public VICT stream boundary.
- The [master specification](../architecture/MASTER-SPEC.md) is canonical. The [decision record](../architecture/DECISIONS.md) explains owner amendments, and [STATE.md](../../STATE.md) records authority and the next handoff.

## Final disposition

The six amendments are accepted and traceable to the stage gates. The owner authorized Stage 00 closure and delivery of Stages 01–06 in sequence. This closes the architecture and repository foundation only. The recorded synthetic probes and upstream source findings are baseline evidence, not qualification of the product. Live distinct models, isolated overlapping runs, provider-approved reasoning and browser cancellation remain required in the [Stage 01 handoff](01-minimal-core.md).
