# Stage 01 candidate: custom OpenAI-compatible provider

VICT foundation commit `f31fc0b9d1e57210d004b71639b772402dfad028`. The exact VICT Mastra local candidate archive SHA-256 is `86141e23fb5f5306b04d74d4d2dedd02d58156ea1dc6a0c875a6221c0adf5538`. Preserve the earlier named-provider and live ChatGPT plan candidates.

## Scope and authority

Tori Settings creates a disabled owner-scoped custom connection with exactly one base URL, exact model ID, and an independently protected key. The model and endpoint are fixed for the lifetime of that connection, and its key can be rotated or removed using normal Settings. A changed model or endpoint requires a new connection. Before sending, the named gateway is selected by the package's native Mastra router in the existing VICT execution path.

The VICT gateway supports public HTTPS Chat Completions endpoints reachable via IPv4, bearer credentials, and text streaming. It does not support local/private, IPv6-only, or non-compatible APIs. It pins the validated public address at connect time, verifies the certificate for the configured hostname, and does not follow redirects. It has no credentials from environment variables, other connections, or conversation state. Logs and receipts do not carry provider input/output or the key. No preexisting owner grant was used or changed.

## Evidence and remaining checks

- Built TypeScript and packed VICT. The exact native fixture test `node test/custom-provider-transport.node.mjs` from the VICT Mastra package (with `MASTRA_OFFLINE=true`) proved native generate, incremental native stream, credential scoping, destination pinning, synthetic redirect denial, and refusal to open a socket for a nonpublic DNS answer. DNS and HTTPS were intercepted, not real network probes.
- Installed the custom package dependency graph in a separate Windows candidate; built the UI. Then installed the final logger-safe archive into that isolated candidate without changing its app code or dependency graph. The Windows Node 24.22.3 offline regression suite `node --test --test-concurrency=4 'test/**/*.test.ts'` passed all 81 tests that command selected, zero failures.
- Normal Settings in the in-app browser could choose Custom OpenAI-compatible API, save the synthetic model and endpoint, verify the connection, enable and use it as the default. A reply streamed through the installed VICT package and Mastra with the HTTPS fixture. A separate host process reused the saved Settings, prior chat, and protected key; a second reply succeeded after restart. The fixture `test/host/fixtures/custom-provider-https.node.mjs` rejects all other outbound DNS and HTTPS calls in that process. The original ChatGPT sign-in and running Tori app were untouched.
- No real endpoint was called. Independent review of the exact candidate and an independently authorized live provider test remain open, along with the other Stage 01 gates. No push, merge, or deployment.

For clean reproduction, copy the exact previous qualification dependency set into an isolated build and update the Mastra archive, integrity and compatible SDK entries to the committed Tori lock values. To use the test-only browser fixture, pass `--import ./test/host/fixtures/custom-provider-https.node.mjs` to Node before the Settings launcher. Do not use this preload in the working app.
