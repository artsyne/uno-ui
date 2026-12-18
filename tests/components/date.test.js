import { expect, it } from 'vitest'
import register, { localValue, zonedClock } from '../../src/components/date'

function mountDate(input, { modifiers = [], t = (key) => `T:${key}` } = {}) {
  let cleanup
  register({
    store: (name) => (name === 'i18n' ? { t } : {}),
    directive: (name, init) =>
      init(
        input,
        { modifiers },
        {
          cleanup: (fn) => {
            cleanup = fn
          },
          effect: (fn) => fn()
        }
      )
  })
  return cleanup
}

it('preserves the initial instant and writes edited local minutes', () => {
  const input = document.createElement('input')
  input.dataset.utc = '1700000000123'
  input.setAttribute('aria-label', 'Time')
  const dispose = mountDate(input, { modifiers: ['time'] })
  expect(input.value).toBe(localValue(new Date(1700000000123)))
  expect(input.dataset.utc).toBe('1700000000123')
  input.value = '2024-02-29T12:34'
  input.dispatchEvent(new Event('input'))
  expect(Number(input.dataset.utc)).toBe(new Date(2024, 1, 29, 12, 34).getTime())
  dispose()
})

it('uses the requested time zone and exposes missing wall minutes', () => {
  const ny = zonedClock('America/New_York')
  expect(ny.parse('2026-07-10T14:00').toISOString()).toBe('2026-07-10T18:00:00.000Z')
  expect(ny.parse('2026-01-10T14:00').toISOString()).toBe('2026-01-10T19:00:00.000Z')
  expect(ny.format(ny.parse('2026-03-08T02:30'))).not.toBe('2026-03-08T02:30')
  expect(zonedClock('Asia/Kathmandu').format(new Date('2026-07-10T18:15:00Z'))).toBe(
    '2026-07-11T00:00'
  )
})

it('supports date-only mode and updates the UTC timestamp from local midnight', () => {
  const input = document.createElement('input')
  input.setAttribute('aria-label', 'Date')
  input.dataset.utc = '1700000000123'
  const dispose = mountDate(input)
  expect(input.type).toBe('date')
  expect(input.value).toBe(localValue(new Date(1700000000123)).slice(0, 10))
  input.value = '2024-02-29'
  input.dispatchEvent(new Event('input'))
  expect(Number(input.dataset.utc)).toBe(new Date(2024, 1, 29).getTime())
  dispose()
})

it('adds the localized fallback label only when the author supplied no name', () => {
  const unlabeled = document.createElement('input')
  mountDate(unlabeled)
  expect(unlabeled.getAttribute('aria-label')).toBe('T:date.label')

  const timed = document.createElement('input')
  mountDate(timed, { modifiers: ['time'] })
  expect(timed.getAttribute('aria-label')).toBe('T:date.time')

  const labeled = document.createElement('input')
  labeled.setAttribute('aria-label', 'Start date')
  const dispose = mountDate(labeled)
  dispose()
  expect(labeled.getAttribute('aria-label')).toBe('Start date')
})

it('rejects nonexistent daylight-saving wall times and clears data-utc', () => {
  const input = document.createElement('input')
  input.setAttribute('aria-label', 'Time')
  input.dataset.utc = '1700000000123'
  input.dataset.timeZone = 'America/New_York'
  const dispose = mountDate(input, { modifiers: ['time'] })
  input.value = '2026-03-08T02:30'
  input.dispatchEvent(new Event('input'))
  expect(input.dataset.utc).toBe('')
  expect(input.validity.customError).toBe(true)
  expect(input.validationMessage).toBe('T:date.invalid')
  dispose()
})

it('removes its input listener on cleanup', () => {
  const input = document.createElement('input')
  input.setAttribute('aria-label', 'Time')
  input.dataset.utc = '1700000000123'
  const dispose = mountDate(input, { modifiers: ['time'] })
  input.value = '2024-02-29T12:34'
  dispose()
  input.dispatchEvent(new Event('input'))
  expect(input.dataset.utc).toBe('1700000000123')
})
