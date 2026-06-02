# Ely Sales Agent UI Update

## Summary

This update redesigns the Ely Sales Agent desktop overlay into a cleaner, more readable Apple-like assistant panel while preserving the existing app behavior. It improves layout, hierarchy, live listening states, focused section navigation, coaching readability, transcript presentation, summary placement, app branding, overlay stability, and several visual bugs in the overlay.

The redesign keeps the existing audio capture, transcription, coaching, summary generation, SQLite save flow, Worker calls, and Electron bridge behavior intact.

## Files Changed

- `windows-shell/src/overlay.html`
  - Global renderer styles, design tokens, animations, menus, cards, bubble, and coaching panel styling.
- `windows-shell/src/overlay.tsx`
  - Renderer JSX layout, view switching presentation, display-only status derivation, and UI-only grouping.
- `windows-shell/src/assets/ElyIcon.png`
  - Existing Ely icon asset used as the header app logo.
- `windows-shell/src/vite-env.d.ts`
  - Vite client typing so renderer image assets can be imported safely.
- `windows-shell/src/main.ts`
  - Overlay window visibility behavior so incidental window/tab focus changes do not hide the overlay.

## Major UI/UX Changes

- Added Apple-like visual tokens for surfaces, borders, radius, shadows, text color, blue accent, green active states, and easing.
- Improved the full overlay panel with soft glass surfaces, stronger text contrast, cleaner spacing, and reusable card styles.
- Added focused view switching so the main panel shows one primary section at a time:
  - Live Coaching
  - Call Transcript
  - Call Summary
- Reworked live mode into a compact listening bubble plus a separate readable coaching panel.
- Prioritized the most useful live guidance so the agent can immediately see what to say next.
- Replaced the text-only `ES` app mark with the existing Ely icon while preserving `ES` as a fallback.
- Stabilized overlay visibility so changing tabs/windows does not automatically send the overlay to tray.
- Improved empty, loading, disabled, warning, and error presentation.
- Added subtle motion for listening and customer speech without making the UI distracting.

## Mode 1: Idle Panel

- Preserved the main idle/full panel workflow.
- Reworked the visual shell into a cleaner floating desktop panel.
- Removed the excessive fixed panel height so the container shrink-wraps to visible content.
- Kept max-height and scrolling for longer content.
- Added focused section navigation through the header menu.
- Kept global controls available:
  - Start Listening / Stop Listening
  - Clear
  - Rep Mic status
  - Customer Stream status
  - Timer
  - Overlay Opacity

## Mode 2: Listening Bubble

- Kept the listening bubble compact and circular.
- Made the bubble act only as a status/listening controller, not a content container.
- Preserved the Stop button behavior.
- Added the timer inside the bubble.
- Fixed timer and Stop button overlap by spacing the internal content upward and reserving room for Stop.
- Added subtle idle/listening animation.
- Added a voice-reactive customer speech pulse when the customer/system stream is active.

## Mode 3: Coaching Panel

- Replaced the previous clipped/droplet-like panel behavior with a separate rectangular coaching card beside the bubble.
- Fixed giant circular/oval clipping by preventing expanded live mode from inheriting the bubble shell radius/overflow.
- Increased the panel width and spacing so the bubble and panel do not overlap.
- Made the panel more solid and readable with high-opacity white and a subtle glass effect.
- Pinned the most important live guidance above the scroll area.
- Kept secondary content scrollable inside the panel.
- Moved extra coaching details and transcript into collapsible sections.

## Header And Menu Changes

- Replaced the header `ES` text badge with `ElyIcon.png`.
- Kept the rounded logo container and centered the icon inside it with padding.
- Added `alt="Ely Sales Agent logo"` for the image.
- Preserved `ES` as the fallback if the logo image fails to load.
- Reworked the header control row into two groups:
  - Left/control group: Menu, status pill, source selector, Worker pill
  - Right/window group: Minimize, Close
- Moved the menu button next to the app/status controls because it controls active panel view.
- Added menu options:
  - Live Coaching
  - Call Transcript
  - Call Summary
- Fixed dropdown alignment so it opens below the menu button.
- Fixed dropdown layering so it appears above cards and panels.
- Added Apple-like dropdown styling with rounded corners, padding, z-index, shadow, and high-opacity background.
- Removed the extra in-content Live Coaching button; view switching now happens through the menu only.

## Live Coaching Changes

- Made Live Coaching the default main view.
- Reorganized coaching data around the highest-value sales guidance.
- Emphasized `Say This` as the primary guidance card.
- Preserved and displayed existing coaching fields:
  - Customer Intent
  - Customer Type
  - Confidence
  - Say This
  - Next Question
  - Next Action
  - Closing Move
  - Empathy Statement
  - Persuasion Tip
  - Whisper
  - Recommended Info
- Added helpful empty/loading states when suggestions are not available yet.

## Call Transcript Changes

- Moved transcript into its own focused menu view.
- Added a clear `Call Transcript` title.
- Improved Agent and Customer turn readability with speaker labels.
- Kept transcript data and rendering intact.
- Kept transcript secondary to live coaching.
- In live coaching panel mode, transcript is available in a collapsible section.

## Call Summary Changes

- Removed the Summary action from the main control panel.
- Moved summary generation into the `Call Summary` card.
- Added `Generate Summary` inside the Call Summary view.
- Preserved the existing `handleGenerateSummary` handler.
- Kept generated summary output inside the Call Summary card.
- Kept the empty state: `End the call to generate a summary.`
- Preserved saved summary display.

## Button And Control Changes

- Start/Stop remains the primary control.
- Clear remains a global utility action.
- Summary generation moved to the Call Summary view.
- Header minimize and close controls still intentionally hide the overlay to tray.
- Tray menu/click restore behavior remains available.
- Disabled states are clearer.
- Header controls are grouped by purpose.
- Overlay Opacity remains in the control panel with visible percentage.

## Layout, Spacing, And Alignment Fixes

- Fixed the main overlay container height so it no longer leaves excess empty space at the bottom.
- Adjusted dashboard content to shrink-wrap and scroll only when necessary.
- Fixed header alignment so controls use the full available width.
- Added proper separation between app/status controls and window controls.
- Increased spacing between the listening bubble and live coaching panel.
- Fixed live expanded shell clipping that caused the coaching panel to appear as a giant circle/oval.
- Improved panel opacity and max-width for readability.
- Kept `Say This` pinned while secondary content scrolls.
- Kept the overlay visible and stable when switching to another window or tab.

## Animation Changes

- Added calm dashboard and bubble entrance animations.
- Added status pulse for loading/active states.
- Added subtle sphere idle/listening animation.
- Added customer-speech animation:
  - Triggered by existing customer/system stream active status.
  - Uses soft scale and glow changes.
  - Reduces when customer speech is no longer active.
- Kept animations subtle and non-distracting.

## Bug Fixes

- Fixed stale `Listening` status after clicking Stop by deriving display status from the canonical stopped/listening state.
- Fixed Rep Mic and Customer Stream badges showing stale active states after Stop.
- Fixed Start button remaining visually disabled after Stop due to stale processing display state.
- Fixed dropdown layering so it appears above cards and panels.
- Fixed dropdown placement so it opens cleanly below the menu button.
- Fixed live coaching panel clipping caused by inherited circular shell styles.
- Fixed timer overlap/crowding inside the listening bubble.
- Fixed excessive empty space at the bottom of the main overlay container.
- Fixed header control alignment and spacing.
- Fixed the header logo by replacing the text-only badge with the Ely icon asset and fallback.
- Fixed overlay auto-hide behavior on tab/window switching by preventing incidental non-quit close events from hiding the window.

## Verification Commands Passed

The following checks were run repeatedly during the redesign and passed after the final changes:

```powershell
npm.cmd run typecheck -w windows-shell
npm.cmd run test -w windows-shell
npm.cmd run build -w windows-shell
git diff --check -- windows-shell\src\overlay.html windows-shell\src\overlay.tsx
git diff --check -- windows-shell\src\main.ts windows-shell\src\overlay.html windows-shell\src\overlay.tsx windows-shell\src\vite-env.d.ts
```

The Windows shell test suite passed:

```text
4 test files passed
15 tests passed
```

## Backend And Business Logic Confirmation

No backend, API, audio, Groq, SQLite, Worker, transcription, speaker classification, or business logic files were intentionally modified as part of the UI redesign.

Most redesign work was limited to renderer UI files:

- `windows-shell/src/overlay.html`
- `windows-shell/src/overlay.tsx`
- `windows-shell/src/assets/ElyIcon.png`
- `windows-shell/src/vite-env.d.ts`

The only Electron shell behavior adjustment was in `windows-shell/src/main.ts` to keep the overlay visible when switching tabs/windows while preserving intentional minimize, close-to-tray, and tray reopen behavior.

Existing unrelated working-tree changes were left untouched.

## Manual Testing Checklist

- Start the Worker and Windows shell using the normal local dev flow.
- Confirm the full idle panel opens cleanly.
- Confirm the header shows the Ely icon instead of the text-only `ES` badge.
- Confirm `ES` appears only if the icon fails to load.
- Confirm the main panel shrink-wraps to visible content without excess bottom space.
- Open the menu and verify it appears above all cards.
- Switch to Live Coaching.
- Switch to Call Transcript.
- Switch to Call Summary.
- Confirm only one main section is visible at a time.
- Confirm `Generate Summary` is inside the Call Summary view.
- Confirm `Generate Summary` is disabled while listening and enabled after transcript exists and listening stops.
- Click `Start Listening`.
- Confirm the listening bubble appears.
- Confirm the timer is readable and does not overlap Stop.
- Confirm the Stop button remains clickable.
- Confirm customer/system activity triggers the soft sphere pulse.
- Confirm the live coaching panel appears beside the bubble when coaching data exists.
- Confirm `Say This` is immediately visible without scrolling.
- Open extra coaching details.
- Open Call Transcript inside the live panel.
- Click Stop and confirm the full panel returns.
- Confirm the status pill returns to Idle.
- Confirm Rep Mic and Customer Stream return to Idle.
- Confirm Start Listening is available again.
- Switch to another app/window/tab and confirm the overlay remains visible.
- Confirm background listening does not stop when switching windows.
- Click Minimize or Close and confirm the overlay intentionally hides to tray.
- Reopen from the tray and confirm the overlay returns.
- Confirm Clear still resets visible session content.
- Confirm warnings and errors appear as toast-style cards.
