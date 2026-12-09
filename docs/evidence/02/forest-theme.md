# Forest light and compact desktop

Owner approved the [GoodUI Forest light reference](https://goodui.dev/themes?preset=forest&font=fraunces&radius=0.5) with a smaller-looking desktop UI. One semantic theme supplies the existing VICT base, catalog and conversation controls. Headings use Fraunces, UI and chat use Manrope, and code uses JetBrains Mono. Fonts are local and licensed.

Compact spacing applies to fine-pointer desktops. In the same browser viewport the sidebar measured 256 to 224 CSS px and the header 62 to 54 CSS px. Browser zoom and chat reading size did not change. Narrow layouts retain their normal controls.

In the in-app browser, compared the actual prior build, sent a simulated chat message, changed the per-chat model, opened agent instructions, and inspected the provider connection form at desktop and 390 CSS px. Contrast spot checks: body 19.49:1, muted text 5.86:1, primary label 6.21:1, focus ring on canvas 3.90:1, danger label 7.92:1.

Production Vite build, native Conversation declaration check and 102 installed tests passed (86 TypeScript and 16 module tests). No live provider, declarations, existing workspace data, VICT pins, merge or deployment changed.

Typography follow-up: Fraunces is reserved for the top-level page title. Verified Manrope on navigation, chat, agent detail headings, and provider dialogs in the rebuilt browser preview.
