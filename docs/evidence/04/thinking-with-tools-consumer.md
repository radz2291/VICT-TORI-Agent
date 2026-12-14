# Windows Tori consumer for Thinking with tools

The owner approved showing the normalized GLM Thinking stream alongside
tools, with the display decision in the app. This candidate uses Tori's
existing Thinking view and the installed VICT–Mastra capability resolver.
The host matches the display source to the route and model. Tool count no
longer excludes a matching display source in Tori when the adapter
advertises all-turn display. Settings reads the same capability.

| Binding | Verified input |
| --- | --- |
| Tori base | `d3da50f436c503e7d54e5362e9b7693db3cfd115`, the exact Windows Stage 4 closeout evidence |
| VICT–Mastra | `18ebba28f22481d788aaeed874840b876024a908` from [VICT draft PR #10](https://github.com/radz2291/vict-02/pull/10) |
| Mastra archive | `7adbd5914398c5a76fd1202cff3c57337dc1689eb42004421752fb97f1a87ae9` SHA-256 · [consumer receipt](../../../vendor/stage04/thinking-with-tools-receipt.json) |
| Installed consumer set | 19 packages at `sha256:29547fe172399525e9f5f191b3e725576ff8ff2a118b2e411ec4932458f8c29a` · Node 24.22.3 and the pinned Windows worker |
| Route | Z.AI Coding Plan `glm-5.3-flash`. The separate standard Z.AI route has no Thinking display source in this package. |

The exact Foundation authoring and host boundary is the [pinned VICT
Foundry skill](https://github.com/radz2291/vict-02/blob/18ebba28f22481d788aaeed874840b876024a908/.agents/skills/vict-app-foundry/SKILL.md).
No new UI primitive, provider route, or effect approval is introduced.
The signed-in Tori process and stored connections remain on their prior
review build.

## Controlled Windows results

- Offline install completed with 408 packages. The production build emitted
  the same 22 browser assets as the earlier review at manifest SHA-256
  `00d982d431d6e1390f8a2ba70e7e8bd396cd0ad736519976e0a79fddd5741b26`.
  The worker manifest was
  `47b1af1cd4a5c5b5d04103c7559229a23212f08dfe3d9c27fcbcf3a30c276f95`.
- The mounted Windows Chat host sent six turns with identical intercepted
  GLM responses across four SDK functions, two SDK skill functions, and zero
  functions. All six streams published Start, two Thinking deltas and End.
  Thinking stayed on its exact reply after closing and reopening the host
  for all three configurations. Follow-up requests carried the prior reply
  and omitted earlier Thinking. Settings advertised both native tools and
  all-turn Thinking for the mounted GLM source.
- The installed native wire fixture also performed the same fictional
  tool call once with display opted out and once with display bound.
  Both continuations sent the exact original provider reasoning with the
  tool result. With display bound, both normalized Thinking segments
  surfaced in order. The received SDK parts and request shape matched the
  opt-out case.
- The exact ChatGPT control preserved four ordered summary segments on each
  of two replies and omitted them from the later request. All 18 capability,
  retention, and browser parser tests passed, including accepted provider
  catalog parity and exact-route checks.

The cumulative owner-catalog browser lifecycle also passed at 1200 and
390 pixels. It verified the 316 API-key choices plus ChatGPT sign-in, the
custom API form, keyboard Prepare, separate Settings approval, Try reload,
installed records, disable and re-enable, exact rollback and warm ordinary
chat after Builder disable. This browser check used the standard Z.AI
transport fixture. The tool-bearing GLM Thinking display was verified
through the mounted Coding Plan host and browser event parser above.

## Reproduce

Use the pinned Node with the locally prepared worker and the exact
isolated checkout. Install from the lock and build the browser assets
before running the host proofs.

```powershell
npm ci --offline
& $node scripts/verify-stage02-package-pins.mjs vendor/stage02/manifest.json package-lock.json
& $node node_modules/vite/bin/vite.js build
& $node --disable-warning=ExperimentalWarning test/host/coding-plan-thinking-wire.proof.mjs
& $node --disable-warning=ExperimentalWarning test/host/stage04-thinking-parity.proof.mts coding-plan var/browser-build $worker
& $node --disable-warning=ExperimentalWarning test/host/stage04-thinking-parity.proof.mts chatgpt var/browser-build
& $node --disable-warning=ExperimentalWarning test/host/stage04-provider-route-parity.proof.mts integrated browser-lifecycle var/browser-build $worker --owner-catalog
& $node --disable-warning=ExperimentalWarning --test test/host/provider-capabilities.test.mts test/host/ordered-thinking-retention.test.ts test/host/reasoning-browser-bridge.test.ts test/host/reasoning-view.test.ts
```

The fixtures intercept every provider request. A provider sign-in, a live
GLM call, and an update of the currently open signed-in instance are
outside this verification.
