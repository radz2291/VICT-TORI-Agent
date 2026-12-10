# Guarded Mastra tool completion overlay

Source checkpoint `1ec3127287d139f6d1448a6c89d1bb0790e6bd5d` on local VICT
`codex/stage02-vict-guarded-tool-append`. Its CF03-derived source checkout
does not contain the full, later Stage 1 guarded adapter. This compatibility
overlay does not rebuild or replace that base: it takes the exact approved
Stage 1 Mastra archive, applies the audited adapter delta, and strips types from
the strict-typechecked helper. `node scripts/prepare-stage02-guarded-mastra.mjs`
reproduces the pinned archive under the workspace Node toolchain with GNU
tar and patch.

A guarded turn with no admitted capability and any unguarded turn keep their
original Mastra per-step storage. Only admitted guarded capability turns
stream with core memory read-only. On successful completion the adapter
submits one native append of the scoped, unique user/assistant batch; the
original storage readback and shared provenance stamp are still required
before a completed turn. Failed, aborted, or truncated guarded tool turns
do not append a partial transcript or retry an effect. A legitimately
completed tool can have its separate durable effect/Activity receipt even if
the parent chat is stopped. An interruption before final stamp is not shown
as confirmed published chat content and does not authorize replay.
