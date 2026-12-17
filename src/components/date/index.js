/**
 * Native calendar and time input. Keep wall time in the control and expose
 * UTC milliseconds separately so an untouched form preserves sub-minute precision.
 */
export function localValue(date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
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
    const format = (date) => localValue(date).slice(0, timed ? 16 : 10)
    const initial = el.dataset.utc
    if (initial && Number.isFinite(new Date(Number(initial)).getTime())) {
      el.value = format(new Date(Number(initial)))
    }
    const update = () => {
      const date = new Date(timed ? el.value : el.value + 'T00:00')
      // Reject nonexistent local times during daylight-saving transitions.
      const valid = Number.isFinite(date.getTime()) && format(date) === el.value
      el.setCustomValidity(el.value && !valid ? i18n.t('date.invalid') : '')
      el.dataset.utc = valid ? String(date.getTime()) : ''
    }
    el.addEventListener('input', update)
    cleanup(() => el.removeEventListener('input', update))
  })
}
