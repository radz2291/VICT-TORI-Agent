# Stage 01 candidate: named API provider discovery

VICT foundation commit: 6702c1a256597161f68b0dfd260adffc11f06335.

The VICT Mastra package exports a read-only provider/model projection of the installed Mastra core 1.64.0 registry and uses the same installed native router for a tool-free Test connection action. The Settings catalog is a projection of host-registered adapters. The UI does not fetch or maintain a provider list. Registry entries are discovery, not model entitlement. Tori keeps the existing OpenAI API route ID, and the independent ChatGPT OAuth adapter stays registered unchanged.

New local Mastra archive: .local-vict/stage01-mastra-provider-catalog/victframework-mastra-0.4.0-rc.1.tgz.
Archive SHA-256: d52b00d1737a42d2a231974881eb1048898b5581f296015806ab12b668438157.

Evidence:

- Compiled VICT Mastra with the pinned TypeScript compiler. Native factory bound exact registry identifiers for OpenAI, Z.AI, and Ollama Cloud offline. Native model checks accepted the synthetic fixture responses from exactly the selected Z.AI and Ollama Cloud routes, and unknown models were rejected. No network calls to those providers.
- Installed the new archive in a separate Tori candidate using the exact previous qualification dependency set with only the Mastra archive and integrity changed. Built the browser assets. The candidate browser displayed native provider names and Z.AI models from the new package. Saving a disabled Z.AI connection using a synthetic key succeeded in the isolated UI, and the Test connection control displayed its selected model and provider-charge disclosure. The ChatGPT sign-in control still appeared. No real account was signed into the new candidate, and its preview did not touch the running app.
- Remaining: custom OpenAI-compatible endpoint support through a distinct VICT Mastra capability; an independently authorized live second connection; and the existing Stage 01 completion gates. No Stage 01 closure, push, merge or production deployment. Preserve the existing ChatGPT workspace.

For reproduction use the previous qualification lock in .local-vict/stage01-ui-authoring/qualification-package-lock.json as the install baseline. Make a separate copy, changing only the Mastra entry path and SHA-512 integrity to the root package-lock values. Do not overwrite the prior archive or qualification lock.
