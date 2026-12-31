// @vitest-environment jsdom
// Component-level axe gate (docs/a11y-design.md §3.5): zero violations on the hydrated Box dialog DOM.
// role="dialog"/aria-modal/aria-labelledby are resolved at runtime by Alpine :binding,
// and the close button's accessible name comes from x-t.aria-label — static template scans would miss/misreport, so use the real runtime.
import { describe, it, expect, afterEach, vi } from 'vitest'
import { bootUno, scanA11y } from '../helpers/axe'

describe('Box axe scan (a11y gate)', () => {
  let dialog

  afterEach(async () => {
    if (!dialog) return
    dialog.close()
    // Alpine hides the backdrop independently of the dialog's removal.
    // Keep jsdom alive until both leave transitions have completed.
    await vi.waitFor(() => {
      expect(document.querySelector('[role="dialog"]')).toBeNull()
      expect(document.getElementById('uno-box-overlay').style.display).toBe('none')
    })
    dialog = null
  })

  it('renders an open dialog with zero axe violations', async () => {
    const { Alpine } = await bootUno()
    dialog = Alpine.store('uno').box.open({ title: 'Dialog title', content: '<p>Dialog body</p>' })
    await vi.waitFor(() => {
      expect(document.querySelector('[role="dialog"]').style.display).not.toBe('none')
      expect(document.getElementById('uno-box-overlay').style.display).not.toBe('none')
    })

    const results = await scanA11y()
    expect(results).toHaveNoViolations()
  })
})
