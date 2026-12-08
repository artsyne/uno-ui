# Migration Guide

This page summarizes behaviour changes that affect upgrades. It is derived from
[CHANGELOG.md](https://github.com/artsyne/uno-ui/blob/main/CHANGELOG.md) and the current source; dates are the ones already recorded in
the changelog.

## Version map

| Version | Date | Main theme |
| :--- | :--- | :--- |
| 0.10.2 | 2026-12-07 | Notify dedupe and transient limits, modal background isolation preserves live regions, toast focus handoff to dialog |
| 0.10.1 | 2026-11-17 | Accessibility refinements: Box naming/inert, Tooltip focus hints, Notify persistence, Tab Space, Valid summary links |
| 0.10.0 | 2026-11-09 | Accessibility contracts, Box fill mode, Tooltip offset function and sizing |
| 0.9.0 | 2026-08-26 | Box extra buttons, Notify progress tracking, Tooltip fixes |
| 0.8.0 | 2026-01-22 | Valid rule arrays (breaking), debounce, match target |
| 0.7.0 | 2026-01-20 | Lazy component initialization |
| 0.6.0 | 2025-12-18 | TypeScript definitions, Valid component, i18n improvements |

TypeScript definitions have been part of the package since 0.6.0 according to the changelog and
the `types/index.d.ts` header. Older README text that said "0.7.0+" was inaccurate.

## Upgrading to 0.10.2

0.10.2 is additive and opt-in; no public API breaks. The notable changes are:

### Notify

- `dedupeKey` is a new per-call option. Without it, behaviour is unchanged. With it, repeated
  calls that share position, type and a nonempty key reuse the visible toast (text updates in
  place, a transient hit restarts an eight-second timer) instead of stacking new toasts.
- `notify.maxVisible` is a new config key, unlimited by default. Set it to cap the newest
  transient toasts per position; persistent (`duration: 0`) toasts are exempt. Hosts that enable
  it should keep persistent errors outside the cap so blocking failures are never hidden.
- Closing a focused toast now hands focus to another visible closable toast, or to the top open
  dialog's content when no other toast can receive it. Hosts that mount dialogs should ensure the
  content root is focusable (the component sets `tabindex="-1"` when absent).

### Box

- Modal background isolation now exempts `#uno-notify-container` and any host live region marked
  `data-uno-live`, so toasts stay clickable and announceable while a modal is open. Hosts that
  render their own live regions outside the box manager should mark them `data-uno-live` to keep
  them active during modals.
- A content request rejected before the box opens no longer leaves a closed box visible.

### Upgrade check

- Existing `notify.show/error/...` calls without `dedupeKey` behave as before.
- If you enable `maxVisible`, verify persistent errors remain visible under load.
- Mark host live regions `data-uno-live` if they must survive modal background isolation.

## Upgrading to 0.10.1

0.10.1 is additive for the public store and directive API. The notable behaviour changes are:

### Box

- New `labelledBy` option. The accessible name resolves `labelledBy` > the title heading > a
  localized `aria-label` fallback.
- The topmost modal now isolates the page background with native `inert` (outside
  `#uno-box-manager`) and restores only the nodes it marked. Nested modals still mark underlays
  `inert` + `aria-hidden`.
- A non-modal box (`modal: false`) no longer renders the backdrop and does not enable the focus
  trap. If you relied on a backdrop for a non-modal dialog, add your own overlay.
- `closeAll()` restores the background isolation; Esc is consumed only by the topmost open box
  (and an open tooltip consumes it first).

### Tooltip

- Default `hover` hints also show on keyboard focus and hide on blur when the pointer is not
  over the trigger.
- Hover, focus and click triggers add the tooltip id to the trigger's `aria-describedby` as a
  token; other tokens are preserved.
- `show()` and `hide()` cancel pending delayed hides, so switching triggers is not overridden by
  an old timer.

### Notify

- `error()` is persistent by default (`duration: 0`). Pass an explicit `duration` to auto-dismiss
  an error.
- Auto-dismiss pauses on hover/focus and resumes with the remaining time instead of resetting.
- The live region is on the message text and HTMX wrapper, not the whole item, so action buttons
  are not re-announced.
- Closing a focused notification moves focus to another visible notification.

### Tab

- Anchor tabs activate on Space via a synthesized click; Enter is covered by the native click.

### Valid

- Error-summary links carry the field name plus message and target the real control (minting an
  id when needed).
- Focus and scroll are separate steps; scrolling honors `prefers-reduced-motion`.

### Upgrade check

- If you relied on error toasts disappearing automatically, pass an explicit `duration`.
- Re-test non-modal dialogs if you relied on the previous backdrop.
- Rebuild Tailwind CSS only if you changed `ui` classes; the default class strings did not change
  in this release.

## Upgrading to 0.10.0

0.10.0 is primarily an accessibility and layout release. The public store and directive names
are unchanged.

### Accessibility

- Box now restores focus to the opener when a dialog closes, and marks underlay dialogs
  `inert` + `aria-hidden`. If you were manually moving focus after closing, remove that work.
- The Box focus trap wraps in DOM order, so a neutral target (the title) no longer lets Tab
  escape.
- Tab implements the APG tabs pattern: `role="tab"`, `aria-selected`, roving `tabindex`,
  Arrow/Home/End navigation, and per-tab/shared panels. If you were adding `aria-selected`
  yourself, the directive now owns it.
- Tooltip click popups set `aria-haspopup`, `aria-expanded`, `aria-describedby`, move focus into
  the popup, and restore focus on close.
- Notify announcement politeness is graded by type: `error`/`warning` use `alert` +
  `assertive`; `success`/`info` use `status` + `polite`.
- Valid generated errors get `role="alert"`, a `${field}-error` id, `aria-describedby` on the
  control, and `aria-invalid` sync. `showCounter` counters get `aria-describedby` and an
  `aria-label`. Multi-field failures render a focusable error summary.
- Box close button, Valid counter and icon hit areas were adjusted for contrast and target size.

### Box

- New `fill: true` mode. The content area, body and HTMX container become a flex column chain;
  without `height`/`heightClass`, `containerFill` is used. Loaded content must continue the
  chain (`flex-1 min-h-0`). See [Fill mode](box-api.md#fill-mode).
- `onContentLoad` still runs after an HTMX swap; focus is recalculated after it.

### Tooltip

- `offset` accepts a function `({ triggerEl, tooltipEl, placement }) => number`, re-evaluated on
  every positioning pass. Throwing or non-numeric results fall back to the default gap.
- The popup size is observed with `ResizeObserver`; late content/fonts re-run positioning.
- Viewport clamping never returns a negative horizontal coordinate; a popup wider than the
  viewport stays at the 10px safe margin.

### Valid

- No rule syntax change in 0.10.0; the accessibility wiring is additive.

## Upgrading to 0.9.0

### Box

- `extraButtons` support was added. Each item takes `text`, optional `position`
  (`'before'`/`'after'`), `buttonClass`, and an `onClick` that may return `false` (or a Promise
  resolving to `false`) to keep the dialog open.
- `confirm()` composes user `onOk`/`onCancel`/`onClose` callbacks with the internal Promise
  resolver instead of letting them overwrite it; closing the dialog resolves `false`.
- `prompt()` composes `onOk`/`onCancel`; `onClose` is passed through but does not resolve the
  prompt Promise (known limitation).
- `handleExtraButton()` was added to the store.

### Notify

- `beginProgress()` / `endProgress()` were added for concurrent progress tracking. `startProgress()`
  / `stopProgress()` remain the direct, uncounted pair.
- `remove()` now hides via `isVisible`, matching the template binding, so leave transitions play.

### Tooltip

- `offset` is honored by `calculatePosition()`; the default gap is 8px on all sides.
- The arrow is rendered from the position result.
- `updatePosition()` reads the returned `position` field (not a removed `placement` field), so
  auto-flip updates reach the store.
- Direct string content is sanitized like target-sourced content.
- `TooltipPlacement` is narrowed to `'top' | 'bottom' | 'left' | 'right'`. Other strings fall
  back to `'bottom'` at runtime.

### Removed

- `window.UnoConfig` is no longer a supported configuration path. Use `Uno.setConfig()`.

## Upgrading to 0.8.0 (Valid breaking change)

### Rules must be in `x-uno-valid`

HTML5 attributes such as `required` and `pattern` are **not** read. Move every rule into the
directive:

```html
<!-- Old: do not rely on HTML5 attributes -->
<input name="email" required type="email" />

<!-- 0.8+: explicit array -->
<input name="email" type="email" x-uno-valid="['required', 'email']" />
```

The directive normalizes a single string or object to an array, but the array form is the
documented contract and preserves order.

### New rule options

- `debounce: 500` delays input validation for expensive/async validators.
- `emptyQuit` (default `true`) skips non-required rules for empty values.
- `realtime: false` disables input-time validation for a rule.
- `match` supports `target` as an alias for `selector`; the implementation also accepts
  `rule.match`.
- `registerValidator()` plus `{ type: 'validator', name: '...' }` is the recommended custom
  validator path.

See [Valid API](valid-api.md).

## Upgrading to 0.7.0

Components are lazily initialized:

- Dialog, notification and tooltip containers are no longer injected at startup. They are
  created on first use.
- Calling a store's `init()` method manually no longer forces DOM injection. Remove manual
  `init()` calls; they are unnecessary.
- The Tab `hashchange` listener starts only after the first tab is registered or activated, so
  pages without tabs are not affected by hash routing.

## Upgrading to 0.6.0

- TypeScript definitions were introduced.
- The Valid component was introduced.
- i18n support was expanded.

## Upgrade checklist

1. Search for `window.UnoConfig`, manual `Uno.init(...)`, and HTML5 validation attributes.
2. Move configuration to `Uno.setConfig()` before Alpine starts.
3. Replace positional `tab.activate('name')` with `activate({ name, group })`.
4. If you override ARIA in Tab, remove the manual `aria-selected`/`tabindex` bindings; the
   directive owns them.
5. Rebuild your Tailwind CSS; new classes were introduced in 0.10.0.
6. Run the full suite:

```bash
npm ci
npm run lint
npm run test:run
npm run build
git diff --exit-code dist
```

7. Manually check focus return, Esc/overlay dismissal, error summaries and the HTMX flows you
   use.

## Related

- [CHANGELOG.md](https://github.com/artsyne/uno-ui/blob/main/CHANGELOG.md)
- [Valid API](valid-api.md)
- [Box API](box-api.md)
- [Tooltip API](tooltip-api.md)
- [Tab API](tab-api.md)
