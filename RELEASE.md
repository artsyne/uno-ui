# Uno UI 0.10.2 — Open Source Release

Uno UI is open source under the MIT License. `0.10.2` is an additive release focused on Notify
deduplication, transient visibility limits, and modal/live-region interaction.

| Item | Value |
| :--- | :--- |
| Package | `@artsyne/uno-ui` |
| Version | `0.10.2` |
| Release date | 2026-12-07 |
| License | MIT |
| Repository | https://github.com/artsyne/uno-ui |
| npm | https://www.npmjs.com/package/@artsyne/uno-ui |
| Website | https://artsyne.github.io/uno-ui/ |

## About the project

Uno is a lightweight UI component library for Alpine.js and Tailwind CSS 4, built around a
Store-First, Directive-Driven architecture with optional HTMX 2 integration.

The library includes Box (dialogs), Notify (toasts), Tooltip, Tab and Valid (form validation).
It ships eleven locales, TypeScript declarations and a small runtime whose only dependency is
Alpine.js.

## Install

```bash
npm install @artsyne/uno-ui alpinejs
```

```html
<script src="https://cdn.jsdelivr.net/npm/@artsyne/uno-ui@0.10.2/dist/uno.umd.js" defer></script>
```

Load Uno before Alpine. See [Getting Started](docs/getting-started.md) for the full setup,
including Tailwind CSS 4 `@source` configuration.

## 0.10.2 highlights

- **Notify**: optional `dedupeKey` reuses a visible toast with the same position and type,
  updates its text in place, and restarts an eight-second timer (respecting hover/focus pauses).
- **Notify**: `notify.maxVisible` caps the newest transient toasts per position; persistent
  notifications are exempt. The default is unlimited.
- **Notify**: closing a focused toast hands focus to another visible closable toast, otherwise to
  the top open dialog's content.
- **Box**: modal background isolation preserves `#uno-notify-container` and host live regions
  marked `data-uno-live`, so notifications stay clickable and announceable.
- **Box**: a content request rejected before the dialog opens no longer leaves a closed box
  visible.

## Project highlights

- Five accessible, dependency-light components.
- Store-First API with lazy container initialization.
- Optional HTMX 2 integration using XHR events only.
- Eleven bundled locales and `x-t` translations.
- TypeScript definitions included in the package.
- Component-level axe scans and keyboard contract tests in CI.

## Project status

Uno is pre-1.0. The public contract is the documented store and directive API; internal
templates and containers may change between minor versions. Security reports should follow
[SECURITY.md](SECURITY.md).

## Documentation

- [English README](README.md)
- [中文 README](README.zh-CN.md)
- [Documentation index](docs/README.md)
- [API reference](docs/README.md#using-components)
- [Migration guide](docs/migration.md)
- [Changelog](CHANGELOG.md)

## License

MIT. See [LICENSE](LICENSE).
