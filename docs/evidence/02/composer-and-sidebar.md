# Composer and sidebar review

New chat is a distinct action above conversations, with a compact header action on narrow screens. Chat options opens above the left side of the stock VICT composer. It groups the existing responder selector and stock model selector. It does not add file uploads, tools, or plugin actions. The workspace-level provider settings, exact per-chat model binding, and legacy one-message scope are unchanged.

The in-app browser verified two simulated models, Tori and Reviewer replying in the same transcript, preservation of an unsent draft when switching, creation of a separate new chat, and retention of the original conversation. At 390 CSS px the title and toolbar do not overlap, the panel fits and opens above its trigger, and Escape restores focus. The production bundle, native declaration compiler check, and 102 regression tests passed. No live accounts or other previews were changed.

## Settings references for a separate pass

Radzi supplied two references: a flat plugin management list with quiet icon/name/description rows, dividers, tabs and a right-aligned control; and Personalization with a page title, grouped sections and controls aligned opposite the setting description. Adapt the hierarchy and spacing to Forest light, not the reference palette. Retain dedicated agent and connection pages and only show controls Tori actually supports. The Settings visual pass is not part of this change.

Approved follow-up: Models & providers and Agents now use flat dividers instead of nested cards. Provider detail keeps descriptions on the left and controls on the right, stacking at narrow widths. Forest colors, separate detail navigation, and all actions are unchanged. Production build passed; in-app browser checked lists and detail pages, the simulated connection test control, the 390 CSS px agent editor, and keeping/discarding an unsaved draft.
