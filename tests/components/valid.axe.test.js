// @vitest-environment jsdom
// Component-level axe gate (docs/a11y-design.md §3.5): Valid's error state has zero DOM violations after hydration.
// The error element (role=alert + stable id) and the input's aria-invalid/aria-describedby wiring are
// injected at runtime by A1 — completely invisible to static template scans, hence real runtime.
import { describe, it, expect } from 'vitest'
import { bootUno, scanA11y, tick } from '../helpers/axe'

describe('Valid axe scan (a11y gate)', () => {
  it('renders a validation error state with zero axe violations', async () => {
    const { Alpine } = await bootUno()

    document.body.insertAdjacentHTML(
      'beforeend',
      `
      <form id="fixture-form">
        <label for="fixture-email">Email</label>
        <input id="fixture-email" name="fixture-email" type="email" x-uno-valid="['required', 'email']" />
      </form>
      `
    )
    Alpine.initTree(document.getElementById('fixture-form'))
    await tick()

    const input = document.getElementById('fixture-email')
    input.value = 'not-an-email'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await tick(150)

    // Precondition assertion: the error element exists and ARIA associations are in place (A1 contract; guards against false-green scans of empty DOM)
    const errorEl = document.getElementById('fixture-email-error')
    expect(errorEl).not.toBeNull()
    expect(errorEl.getAttribute('role')).toBe('alert')
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect((input.getAttribute('aria-describedby') || '').split(/\s+/)).toContain(
      'fixture-email-error'
    )

    const results = await scanA11y()
    expect(results).toHaveNoViolations()
  })
})
