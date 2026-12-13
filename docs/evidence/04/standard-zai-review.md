# Standard Z.AI API for the integrated Windows review

## Foundry brief · 14 December 2026 MYT

Start on integrated review `e34a535844cb6a6c99d68aa7801d9421d69bd78f`. Preserve the same cumulative Tori workspace composition and exact Stage 4 Operator, Builder and worker. The standard API is an explicit choice when launching a fresh isolated review workspace. The existing Coding Plan launcher arguments continue to select their original route. The selected provider is the sole Settings catalog entry and supplies the same exact route identity to Builder, generated chat actions and Scene Review.

| Owner journey | Installed control and trusted boundary | Verification |
| --- | --- | --- |
| Add a standard development connection | Stock Models & providers feeds the protected vault and the existing VICT Mastra catalog | Select only registered `zai` / `glm-5.3-flash`. Prove the endpoint and fictional credential at the interceptor. A fresh launcher starts with an empty vault. |
| Send, prepare, try and review | Ordinary Conversation uses the same native admission, exact Builder approval, generated stock form and history | Script streamed replies and tool results at the actual Chat Completions boundary. Use the same native app and preserve the separate Settings installation decision. |
| Existing review paths | Existing Coding Plan launcher and exact one-shot qualification | Verify the old selection stays the default for the original launcher command. Bind standard API use to the directory of a genuine integrated review. |

Use VICT CF03 `4bfac02691539cb9f02aef3b7753a1030e99b2cf` and the existing 19-archive receipt. Public catalog discovery from the installed VICT Mastra export lists `zai` and `glm-5.3-flash`. The installed Mastra registry resolves that route to `https://api.z.ai/api/paas/v4`. Standard Chat Completions documents the same model, bearer authentication, SSE, functions and automatic tool selection. Ordinary streaming can deliver a complete function call in an SSE event. The separate `tool_stream` option is outside this review. [Standard API](https://docs.z.ai/api-reference/introduction) · [Chat Completions](https://docs.z.ai/api-reference/llm/chat-completion)

Only controlled provider responses are in scope. The live check requires a user-owned development connection approved for standard API use by this isolated Tori workspace.

## MyTingkap offline verification · 14 December 2026 MYT

Executable `dea0b9ba7e2f36dd2acf795b19152681975fe86c` on Node 24.22.3 and Vite 6.4.3. The unchanged lock and 19 archives verified at `sha256:cc6fa2e07cd9a608fd0501a4c5e7f49b207aeb4b6f3594eaa9468d2e6187bd4d`. The compiled asset manifest covers 22 files at `sha256:712ab338439f38b627cc67c6145bcdf154e88ecdd45229fa17b673f5a13890dc`. Hash the sorted UTF-8 LF manifest with lowercase file SHA-256, two spaces and each forward-slash relative path per line. A separate cold start served the same bytes for every asset, kept installed app release `v1_1934ffa9db2d7fc8b48052070ac57bae589c86458a8c0c7125c80288419659d7`, showed only standard Z.AI in Models & providers and had zero saved connections. Ordinary Send awaited setup. No external request was attempted on startup.

- **Standard API request path.** Ordinary Models & providers saved and tested a synthetic credential in the isolated workspace. An intercepted request confirmed the precise `/api/paas/v4/chat/completions` endpoint, POST, the synthetic bearer and `glm-5.3-flash`. The tool-free check used a non-streaming response. Ordinary chat used SSE and the existing function schema with automatic tool choice. The captured function names fit the documented character and length requirements. The same test refused to register the unselected Coding Plan route. Coordinator startup also rejected a standard selection outside its genuine integrated review.
- **Native and browser workflow.** The intercepted standard API stream supplied the Builder tool call and a separate installed record tool call. The native proof observed an explicit preparation decision, two Try entries on one date with the latest next step, and separate installation approval. In the installed workspace, the form and chat produced two records. Disable/re-enable restored their view, and a separate compatible rollback retained both records. The native selection occurrences were 2 → 3 → 4. The actual desktop Chromium lifecycle and narrow Settings check also passed.
- **Failures and existing paths.** A scripted HTTP 400 and a broken stream both produced the existing failure outcome. The original launcher command still exposed Coding Plan and completed a synthetic check and reply. 6 scoped Provider Settings, Stage 3 preflight and exact one-shot permit regressions passed. Independent source review confirmed that the standard API permit is tied to the actual serving directory. Composing a release uses the offline adapter in its separate compile-only sandbox. The compile-only host keeps its existing selection refusal and receives no standard API permit or credential.

All provider responses above were generated locally. The standard API approval gate remains open. The prior owner workspaces and browser tabs were preserved.

## Launch and verify

Build with the pinned Node and package lock in this review checkout. Prepare the native worker with the repository script and the pinned Wasmtime and QuickJS-NG inputs, or use the matching prepared worker. Its receipt binds exact supervisor source bytes. MyTingkap verification reused the validated worker and its matching source line endings. [Windows worker preparation](mytingkap-native-preview.md#windows-worker-and-package-pins)

```powershell
# Pass the matching prepared Windows worker and a new private ready-file path.
$reviewReady = Join-Path (Get-Location).Path ('var/standard-zai-review-' + [guid]::NewGuid().ToString('N') + '.json')
& $toriReviewNode scripts/review-stage04-windows.mts $toriReviewWorker $reviewReady --standard-zai
```

Use the ready file's one-use browser address locally. Stop the disposable launcher with Ctrl+C or by creating the ready path followed by `.stop`. The original invocation with two arguments selects the earlier Coding Plan route.

To reproduce the controlled proof, set the browser fixture environment documented in the earlier Windows evidence. These commands start their own disposable workspaces and intercept all provider traffic.

```powershell
$fixture = 'test/host/stage04-provider-route-parity.proof.mts'
foreach ($scenario in 'success', 'lifecycle', 'http-400', 'stream-drop', 'browser-lifecycle') {
  & $toriReviewNode $fixture integrated $scenario var/browser-build $toriReviewWorker --standard-zai
  if ($LASTEXITCODE -ne 0) { throw "Standard Z.AI fixture failed: $scenario" }
}
& $toriReviewNode $fixture integrated success var/browser-build $toriReviewWorker
```

Live verification needs a user-owned **standard Z.AI API** development connection authorized to use `glm-5.3-flash` in the new isolated Tori workspace. Configure it through the approved Settings flow only when live testing is authorized. The earlier Coding Plan connection remains bound to its original workspace.
