/**
 * Native calendar and time input. Keep wall time in the control and expose
 * UTC milliseconds separately so an untouched form preserves sub-minute precision.
 */
export function localValue(date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

/**
 * Project an instant onto the Gregorian wall clock in an IANA time zone.
 * Use numeric parts so neither separators nor the user's numbering system
 * affect the machine-readable HTML input value.
 */
export function zonedClock(timeZone) {
  const clock = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  })
  const format = (date) => {
    const parts = Object.fromEntries(
      clock.formatToParts(date).map(({ type, value }) => [type, value])
    )
    return (
      parts.year.padStart(4, '0') +
      '-' +
      parts.month +
      '-' +
      parts.day +
      'T' +
      parts.hour +
      ':' +
      parts.minute
    )
  }
  const parse = (value) => {
    const target = Date.parse(value + 'Z')
    let instant = new Date(target)
    // Correct the initial UTC guess for the offset at the requested time.
    // A second pass handles transitions. The caller verifies the round trip.
    for (let i = 0; i < 2 && Number.isFinite(instant.getTime()); i++) {
      const diff = target - Date.parse(format(instant) + 'Z')
      if (!diff) break
      instant = new Date(instant.getTime() + diff)
    }
    return instant
  }
  return { format, parse }
}

export default (Alpine) => {
  Alpine.directive('uno-date', (el, { modifiers }, { cleanup, effect }) => {
    const timed = modifiers.includes('time')
    el.type = timed ? 'datetime-local' : 'date'
    const i18n = Alpine.store('i18n')
    if (
      !el.hasAttribute('aria-label') &&
      !el.labels?.length &&
      !el.hasAttribute('aria-labelledby')
    ) {
      effect(() => el.setAttribute('aria-label', i18n.t(timed ? 'date.time' : 'date.label')))
    }
    const clock = el.dataset.timeZone ? zonedClock(el.dataset.timeZone) : null
    const format = (date) =>
      (clock ? clock.format(date) : localValue(date)).slice(0, timed ? 16 : 10)
    const initial = el.dataset.utc
    if (initial && Number.isFinite(new Date(Number(initial)).getTime())) {
      el.value = format(new Date(Number(initial)))
    }
    const update = () => {
      const value = timed ? el.value : el.value + 'T00:00'
      const date = clock ? clock.parse(value) : new Date(value)
      // Reject nonexistent local times during daylight-saving transitions.
      const valid = Number.isFinite(date.getTime()) && format(date) === el.value
      el.setCustomValidity(el.value && !valid ? i18n.t('date.invalid') : '')
      el.dataset.utc = valid ? String(date.getTime()) : ''
    }
    el.addEventListener('input', update)
    cleanup(() => el.removeEventListener('input', update))
  })
}
