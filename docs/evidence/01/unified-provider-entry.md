# Unified provider connection entry

Local UI slice based on Tori 8d4413c. Settings has one **Add connection** button. The method chooser opens either **Sign in with an account** (ChatGPT when the existing host enables sign-in) or **Use an API key** (the existing searchable provider setup). Saved rows and detail views label the existing route metadata as **Account sign-in** or **API key**. The stage, provider contracts, callback implementation, configuration, model routing and credentials are unchanged.

## Verification on MyTingkap

- Built with the pinned Node 24.22.3 and installed VICT packages: production Vite build passed (1,497 modules; existing chunk-size warning).
- Six assertions in the five existing provider regression test files passed: the browser settings transport, ChatGPT plan provider, Environment sign-in/callback, OpenAI API provider, and provider Settings HTTP.
- An isolated local browser with external network blocked started sign-in from Add connection > Sign in with an account > ChatGPT. The actual local callback accepted one simulated exchange, then the normal Return to Tori link reopened Settings. No other accounts appeared in the chooser, and no API-key input appeared in the account path.
- Using the same workspace, Add connection > Use an API key opened provider search and saved a synthetic OpenAI API connection. The same list showed the ChatGPT account connection and the API key connection with distinct labels. Provider checking and credential/removal dialogs continued to render and work. Back from both steps focused the method heading; Escape closed the dialog and restored focus to Add connection.
- The browser captured both connection paths on desktop and at 390px width. The provider/model options remained within the dialog body without occluding the footer. The local-only fixture and screenshots are under the ignored worktree directory var/ui-review; the final screenshot pack is pass-1-final. Useful frames: 03 (method chooser), 29-account-choice, 34 (simulated callback), 12 (mixed list), 32 and 33 (compact chooser).

No production account, live provider requests, existing Tori data, remote push or deployment was exercised. This verifies the real local UI and callback integration with a synthetic provider, not an external sign-in.