# Integrated GLM route comparison · 14 December 2026 MYT

The owner reports that the same GLM key works routinely. The earlier one-shot Film Practice Log build completed live on native Windows. The integrated app's earlier live chat turns failed before any tool invocation, and its independent Settings check returned unavailable. Those earlier records contain no authenticated HTTP status, provider error code or transport failure classification. The live cause remains open. [Prior live success](mytingkap-live-glm.md) · [Integrated checkpoint](integrated-owner-review.md#morning-handoff--13-december-2026-myt)

## Source and fixture

The comparison ran on MyTingkap with Node 24.22.3 and the prepared native Windows worker. The one-shot source was `588dd9ed204dc0ca6a3da5d24adb82dcae15774b` and the integrated review source was `75902cd84458065c30452b68f4ff6b72f2250cdc`. The integrated executable matches `e4beb9b0135dbb768fb52f0951ca4462a47008b5`. Verification matched all 19 archives at `sha256:cc6fa2e07cd9a608fd0501a4c5e7f49b207aeb4b6f3594eaa9468d2e6187bd4d` with the [VICT CF03 baseline and recorded overlays](../00/README.md). The original installed VICT Mastra provider-model member matched SHA-256 `95089d1c8699de04f58eedebbb2002640f68b7a272ba5532290be8667e13a9c5`. The review-only probe patch was reverted in the disposable test consumer before this comparison.

The harness starts the native Windows app in disposable workspaces with one fictional connection. It uses authenticated local Settings and native Conversation HTTP requests through the actual launcher. The saved fixture connection is exercised from Settings through vault lookup and model resolution to the intercepted request. The harness supplies the response in memory and prints protocol metadata only. Both launches ran in the same fixture environment. It recorded proxy, extra CA and Node option flags by presence only. Neither launcher sets a provider proxy or overrides router transport. The historical live processes' environment and network timing remain unverified.

| Controlled response | Earlier one-shot | Integrated app |
| --- | --- | --- |
| HTTP 200 with a plain answer | Completed and preserved the reply | Completed and preserved the reply |
| HTTP 400 with a fictional provider error | Chat failed before tool dispatch. Shared probe returned unavailable. | Same outcome |
| Response body throws a transport error | Chat failed before tool dispatch. Non-streaming probe still passed. | Same outcome |
| Connection check entry point | Launcher rejects the Settings test before dispatch. The harness then calls the same installed adapter's tool-free probe with the fictional credential. | Ordinary Settings Test connection retrieves the fictional credential and calls the shared probe. |
| Fresh Daily Reset with a scripted tool-call stream | Outside the one-shot Film Practice Log scope | Explicit VICT approval → real Builder staged Daily Reset → Try form saved two fictional entries → history returned one distinct date and the latest next step. The selection occurrence stayed the same. |

The probes sent one non-streaming request per case with matching captured request shape. The fixture requires the outbound credential to match its fictional connection using a boolean assertion. The chat turns sent one request per case with the same route, destination, model, request keys, streaming flag, and automatic tool choice. Both initial requests had system and user message roles. The first difference in the chat request envelope was the integrated app's additional Scene Review tool. Both offered the same Builder schema. The integrated launcher also enables the Scene Review instructions and uses ordinary chat admission with a separate Builder preparation decision. The tool-free probe has no Scene Review or Builder schema. The ordinary fixture requests first reached the interceptor in roughly 90–130 ms and settled within 200 ms after Send. These are local timings. In the Daily Reset run a second streamed request followed the tool result after approval and native preparation.

## Reproduction

Use isolated consumers with the exact archived dependency set, built browser assets and the prepared native Windows worker. Run from each checkout root. Copy [the fixture](../../../test/host/stage04-provider-route-parity.proof.mts) into the same path in the historical checkout. The integrated CLI uses the checkout's `var/browser-build`. Each case creates its own temporary workspace and connection.

```powershell
$fixture = 'test/host/stage04-provider-route-parity.proof.mts'
# From the historical checkout root
foreach ($scenario in 'success', 'http-400', 'stream-drop') {
  & $toriReviewNode $fixture one-shot $scenario var/browser-build $toriReviewWorker
  if ($LASTEXITCODE -ne 0) { throw 'One-shot fixture failed' }
}
# From the integrated comparison revision
foreach ($scenario in 'success', 'http-400', 'stream-drop', 'build') {
  & $toriReviewNode $fixture integrated $scenario var/browser-build $toriReviewWorker
  if ($LASTEXITCODE -ne 0) { throw 'Integrated fixture failed' }
}
```

## Remaining live gate

The app passed at the controlled provider boundary. Model resolution, vault lookup with fixture data, request construction and terminal state showed no unexpected divergence. The live failure remains unresolved. The next authorized live measurement should be a single tool-free check on the approved route, with reviewed capture at the provider boundary of HTTP status or transport error class and elapsed time only. Keep the owner connection in its existing workspace. A successful integrated live reply and fresh candidate still gate owner review. The existing integrated listener stayed on the original process. The staged Daily Reset and both saves belonged to the disposable fixture. [Exact installation and rollback evidence](generated-operator.md) remains separate.
