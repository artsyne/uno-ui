# Date API

`x-uno-date` binds a native calendar or date-time input and keeps a machine-readable UTC
timestamp in `data-utc`. The browser supplies the picker, keyboard controls, constraints and
accessible name resolution.

## Minimal example

```html
<label for="entry-date">Date</label>
<input id="entry-date" type="date" x-uno-date data-utc="1797426000000" />

<label for="entry-time">Date and time</label>
<input
  id="entry-time"
  type="datetime-local"
  x-uno-date.time
  data-time-zone="Asia/Tokyo"
  data-utc="1797426000000"
/>
```

Read `input.dataset.utc` after the native `input` event, or submit the native input value. The
directive writes UTC milliseconds as a string; an invalid or empty value clears the attribute.
Both modes use minute precision.

## Directive

| Syntax            | Native type      | Behaviour                                                                           |
| :---------------- | :--------------- | :---------------------------------------------------------------------------------- |
| `x-uno-date`      | `date`           | Sets a local calendar date. The native form value is `YYYY-MM-DD`.                  |
| `x-uno-date.time` | `datetime-local` | Sets a local wall-clock date and time. The native form value is `YYYY-MM-DDTHH:mm`. |

The directive can be used on an `<input>` without a store. It reads and writes these attributes:

| Attribute        | Type                    | Default           | Description                                                                                                                                       |
| :--------------- | :---------------------- | :---------------- | :------------------------------------------------------------------------------------------------------------------------------------------------ |
| `data-utc`       | `string` (milliseconds) | —                 | Initial instant and the machine-readable value updated after input. If absent, the browser's local time zone is used.                             |
| `data-time-zone` | IANA time zone          | Browser time zone | Projects the instant onto that time zone for display and interprets edited wall time in it. Must be a valid IANA zone (for example `Asia/Tokyo`). |

On initialization, a valid `data-utc` is formatted into the native input value. Untouched forms
keep the original millisecond value, including sub-minute precision. On `input`, the directive
parses the wall time, updates `data-utc`, and validates the round trip. A nonexistent local time
during a daylight-saving transition clears `data-utc` and sets native custom validity with the
localized `date.invalid` message.

When the input has no `aria-label`, `aria-labelledby`, or associated `<label>`, the directive sets
a localized `aria-label` from `date.label` (date mode) or `date.time` (date-time mode). Add your
own visible label whenever possible. The directive removes its `input` listener on cleanup.

## Store API

None. The Date plugin is directive-only. It is registered with the other built-in plugins and is
also exported as `date` for explicit registration:

```javascript
import { date } from '@artsyne/uno-ui'
```

## Events

Native input events are used; no custom events are emitted. Listen to `input` and read
`event.currentTarget.dataset.utc`.

## Accessibility

- Uses the browser's native `date` / `datetime-local` control and its native keyboard and picker
  behaviour.
- Reuses an author-provided label or ARIA name; only fills a missing name with the localized
  `date.label` / `date.time` string.
- Invalid wall times use native constraint validation via `setCustomValidity`; there is no custom
  error element or custom focus trap.
- The plugin has no visual container or styling tokens.

## Notes

- Values have minute precision; seconds are not editable.
- A plain date is interpreted as local midnight in the selected time zone.
- `data-time-zone` must be a valid IANA identifier.
- The plugin handles `input`; it does not dispatch a synthetic `change` event.

## Related

- [i18n](i18n.md) — locale keys include `date.label`, `date.time` and `date.invalid`.
- [Components overview](components.md)
- [Accessibility](accessibility.md)
- [Home](README.md)
