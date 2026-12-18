# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this
project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **Date**: `x-uno-date` and `x-uno-date.time` bind native calendar and date-time inputs,
  optionally project a `data-utc` millisecond timestamp through an IANA `data-time-zone`, expose the
  updated instant on input, and validate daylight-saving gaps with localized native validity.
- **Box**: optional `footerStatusId` renders an externally managed, polite live status region in
  the footer. The region is hidden while empty, so it does not reserve a row; `footerStatus` is its
  UI style token.

## [0.10.2] - 2026-12-07

### Added

- **Notify**: optional per-call `dedupeKey` reuses a visible toast with the same position and
  type, updates its text in place and restarts an eight-second timer (respecting hover/focus
  pauses); passing `duration: 0` makes the reused toast persistent.
- **Notify**: `notify.maxVisible` caps the newest transient toasts per position; persistent
  toasts are exempt. The default is unlimited.

### Fixed

- **Box**: modal background isolation preserves `#uno-notify-container` and host live regions
  marked `data-uno-live`, so toasts stay clickable and announceable while a modal is open.
- **Box**: a content request rejected before the box opens no longer leaves a closed box visible.
- **Notify**: closing a focused toast hands focus to another visible closable toast, otherwise
  to the top open dialog's content.

## [0.10.1] - 2026-11-17

### Added

- **Box**: accessible-name contract — `aria-labelledby` resolves `labelledBy` > the title `h3` >
  a localized `aria-label` fallback (`box.dialog`), bound with `null` so the unused attribute is
  truly removed; new `labelledBy` option. `prompt` uses a visible `<label for>` and a localized
  title (`box.prompt`).
- **Box**: a topmost modal isolates the page background with native `inert` (the `<body>`
  children outside `#uno-box-manager`), so focus cannot escape in any engine. Close restores only
  the nodes the component inented, preserving the application's own inert state; `closeAll()`
  restores the background too. Non-modal boxes (`modal: false`) never isolate the background.
- **Tooltip**: default `hover` hints also respond to keyboard focus (show on focus, hide on blur
  when the pointer is not over the trigger); hover/focus/click triggers associate the trigger's
  `aria-describedby` with the stable tooltip id as a token, preserving any other references and
  removing only that token on hide.
- **Notify**: `error()` is persistent by default (`duration: 0`, an explicit duration overrides);
  auto-dismiss pauses on hover/focus and resumes with the remaining time rather than resetting;
  the live region (`role`/`aria-live`) sits on the message text and the HTMX content wrapper, not
  the whole item, so action buttons are not re-announced; closing a focused notification hands
  focus to another visible notification.
- **Tab**: anchor tabs activate on Space (synthesized click, `preventDefault` stops page scroll,
  repeat-guarded against key hold); Enter is covered by the native click.
- **Valid**: multi-field error-summary links carry the field name (label / `aria-label`, falling
  back to the field name) plus the error message and anchor the real control — minting a stable
  id when the control has none instead of targeting the non-focusable inline error div. Focus and
  scroll are separate steps and scrolling honors `prefers-reduced-motion`.

### Fixed

- **Box**: ESC is consumed only by the topmost open box, and an open tooltip consumes it first;
  the deferred initial autofocus bails out after close so it never overrides the opener focus
  that `close()` already restored.
- **Tooltip**: `show()` / `hide()` cancel any pending delayed hide, so switching quickly between
  triggers keeps the new tooltip instead of being hidden by the old timer.

### Tests

- Added box background-inert isolation, tooltip directive focus/describedby, notify
  timing/persistence/focus-handoff and tab keyboard suites; the box focus fixtures now mount
  dialogs inside `#uno-box-manager` to match production. Full suite: 527 tests green, including
  the five component axe scans.

## [0.10.0] - 2026-11-09

### Added

- **Valid**: error elements get `role="alert"` and a stable `${field}-error` id; the control is
  wired with `aria-describedby` and `aria-invalid`.
- **Valid**: `showCounter` counters are linked to the input via `aria-describedby` and carry a
  full-sentence `aria-label`.
- **Valid**: multiple field failures render a focusable error summary with jump links, keeping
  the inline errors.
- **Notify**: announcement politeness is graded by type — `error` / `warning` keep `alert` +
  `assertive`, `success` / `info` use `status` + `polite`.
- **Notify** / **Box**: close-button accessible names come from the Uno i18n keys.
- **Tab**: WAI-ARIA APG tabs pattern — `role="tab"`, `aria-selected`, roving `tabindex`,
  Arrow/Home/End navigation, per-tab and shared panels.
- **Box**: closing restores focus to the opener, and underlay dialogs are marked `inert` +
  `aria-hidden`.
- **Box**: `fill` mode passes the remaining height down to loaded content.
- **Tooltip**: `trigger: 'click'` popovers implement the full keyboard contract
  (`aria-haspopup`, `aria-expanded`, `aria-describedby`, focus into the popup, Arrow/Home/End
  navigation, Esc/outside-click close with focus restore).
- **Tooltip**: the popup size is observed after opening, so content injected later (HTMX, late
  fonts, language switches) re-runs collision-aware positioning.
- **Tooltip**: `offset` accepts a function `({ triggerEl, tooltipEl, placement }) => number`,
  re-evaluated on every positioning pass.

### Fixed

- **Tooltip**: viewport clamping never returns a negative horizontal coordinate.
- **Box**: the focus trap is DOM-order aware, so Tab no longer escapes a modal whose only
  tabbable element precedes the neutral focus target.
- **Box**: the floating close button reaches ≥3:1 token contrast in light mode.
- **Valid**: counters, focus rings and spinners use AA-oriented colour tokens in both themes.
- **Valid**: `x-uno-valid` binding-tag validation.
- Icon-only controls: hit areas widened to at least 24×24 CSS px.

### Tests

- Component-level axe scanning over all five components with real Alpine hydration, wired into
  CI.

### Documentation

- Restructured the documentation under `docs/`, added getting-started, concepts, configuration,
  i18n, theming, HTMX, CSP, accessibility, troubleshooting and migration guides, rewrote the
  component API pages against the 0.10.0 source, and added community issue/PR templates and a
  security policy. The root README now defaults to English with a Chinese translation; all other
  documentation is English.

## [0.9.0] - 2026-08-26

### Added

- **Box**: `extraButtons` support — custom buttons with `position`, `buttonClass`, and async
  `onClick` (`return false` keeps the dialog open). New `handleExtraButton()` store method and
  `extraBtn` default style.
- **Notify**: public `beginProgress()` / `endProgress()` API for external progress tracking with
  concurrent-request counting.

### Fixed

- **Tooltip**: the `offset` option is now honored by `calculatePosition()`; horizontal
  placements use the same default gap (8px) as vertical ones.
- **Tooltip**: the arrow element is now rendered; `calculatePosition()` returns an arrow anchor
  relative to the tooltip box.
- **Tooltip**: `updatePosition()` reads the `position` field returned by `calculatePosition()`.
- **Tooltip**: direct string content is sanitized like target-sourced content.
- **Notify**: `remove()` writes `isVisible`, so leave transitions play.
- **Box**: `confirm()` / `prompt()` compose user `onOk` / `onCancel` callbacks with the internal
  Promise resolver instead of letting them overwrite it. `confirm()` also resolves on close;
  `prompt()` does not resolve on close (known limitation). An `onOk` returning `false` keeps the
  dialog open.

### Changed

- **Tooltip**: `TooltipPlacement` narrowed to `top | bottom | left | right`; other strings fall
  back to `bottom` at runtime.
- Removed the long-deprecated `window.UnoConfig` global type declaration; use
  `Uno.setConfig()`.

### Documentation

- Rewrote `docs/tab-api.md` to document the Store-First API (`x-uno-tab` +
  `Alpine.store('uno').tab`).
- Fixed README customization examples (real `ui` structure, `Uno.setConfig()`).

## [0.8.0] - 2026-01-22

### Added

- **Valid**: array-based rule configuration with ordered execution.
- **Valid**: `debounce` option for async/heavy validators.
- **Valid**: improved custom validators (function, regex, async, composite).
- **Valid**: `match` rule supports `target` as an alias for `selector`.
- **Valid**: `emptyQuit` option (default enabled) skips non-required rules for empty fields.
- **Valid**: `realtime: false` disables input-time validation for a rule.

### Changed

- **Valid (breaking)**: HTML5 attributes such as `required` and `pattern` are no longer read.
  All rules must be declared in `x-uno-valid`.
- **Valid**: `x-uno-valid` expects an array (a single string or object is normalized to one).

### Fixed

- **Valid**: `realtime: false` is respected for input events.
- **Valid**: `match` rule issues with password confirmation.
- Improved JSDoc comments for IDE support.

## [0.7.0] - 2026-01-20

### Changed

- **Lazy initialization**: `box`, `notify`, `tab` and `tooltip` no longer inject global DOM
  containers at startup. Containers are created when a component is first used.
- **Tab**: the `hashchange` listener starts only after the first tab is registered, so pages
  without tabs are not affected by hash routing.
- **Breaking (internal)**: store `init()` methods no longer trigger DOM injection. Manual calls
  are unnecessary.

### Fixed

- Avoided eager `ensureContainer` calls that caused unnecessary DOM mutations.

## [0.6.0] - 2025-12-18

### Added

- TypeScript definitions.
- Valid component.
- Expanded i18n support.

### Changed

- Updated dependencies.
