import { expect, it } from 'vitest'
import register, { localValue } from '../../src/components/date'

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
