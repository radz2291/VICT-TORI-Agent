# TORIS4-009 · Protected proposal host seam

**Offline preflight PASS; live qualification HELD.** Base integration commit
`710be85834dbeb6503210e39df1a97a3c07fe003`. This patch does not run the model,
read a credential, change the isolated release, qualify the builder integration
by itself, or authorize installing the candidate.

Only the trusted in-process isolated launcher can attach a lease. Its scope is
the exact installed `tori.builder.prepare@1` action,
`tori.builder.prepare.input@1` contract and
`tori.builder.prepare.effect@1` workflow, in a disposable Linux host.
The lease additionally pins workspace, actor, session, source package closure,
native release/occurrence and workflow activation, extension epoch, provider
connection/model/settings, exact fictional prompt, normalized arguments and
worker program/input digests. It does not trust any of those from a model
argument or HTTP body. No global quiet approval is set. The regular native
per-invocation approval branch remains intact. No fake approval ID exists in
the qualification branch.

One durable turn reservation is acquired before provider execution. The
tool still enters VICT's honest quiet-write decision, verifies its real native
running invocation fence and exact argument digest, and allows only the
one `candidate.prepare` broker binding, including the graph run ID and
idempotency key. The executor rejects other prompts and nonempty prior chat
and requires current settings/release/epoch. Closing the turn revokes the
lease. The 006 adapter must actually bind and consult the supplied synchronous
broker fence at broker commit and at staging, after fresh durable checks. Neither
006's detached preview nor the qualification lease registers or activates a
candidate in the serving host.

```sh
npm ci
npm run build
node --disable-warning=ExperimentalWarning --test test/stage04/live-proposal-permit.test.mts test/host/stage04-chat-write.proof.mts test/host/stage03-live-route-preflight.test.mts test/host/chat-extension-tool-epoch.test.mts
```

**7/7 focused checks pass.** These include native recorded quiet disposition
and refusal of a second effect, exact launcher prompt/role/revision/route and
epoch fences, no credential/real model request on the development route
preflight, and the existing native decision and card epoch behavior. The real
stock-chat builder-and-broker path must be repeated against the integrated
server and exact suite before requesting an actual model.

## Literal execution blocker

The installed Z.AI Coding Plan registry pins
`https://api.z.ai/api/coding/paas/v4` and `glm-5.3-flash`; Tori's matching
development adapter has no credential bootstrap and uses a dedicated
connection. The reviewed Linux cloud worker lane has no verified dedicated
GLM connection and its configured network allowlist does not include
`api.z.ai`. The prior Windows MyTingkap live proof exercised Stage 3 only:
the Stage 4 isolated builder explicitly rejects native Windows. A qualified
Linux/WSL worker host must combine supported worker containment, authorized
official-provider access and an explicitly configured development connection
on that same host. None of those requirements justifies transferring a
credential, changing network policy, or weakening worker isolation.
