import { expect, it } from 'vitest'
import register, { localValue, zonedClock } from '../../src/components/date'

it('preserves the initial instant and writes edited local minutes', () => {
  const input = document.createElement('input')
  input.dataset.utc = '1700000000123'
  input.setAttribute('aria-label', 'Time')
  let dispose
  register({
    store: () => ({}),
    directive: (_, init) =>
      init(
        input,
        { modifiers: ['time'] },
        {
          cleanup: (fn) => {
            dispose = fn
          }
        }
      )
  })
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
