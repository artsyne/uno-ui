// @vitest-environment jsdom
// Component-level axe gate (docs/a11y-design.md §3.5): zero violations on the hydrated Box dialog DOM.
// role="dialog"/aria-modal/aria-labelledby are resolved at runtime by Alpine :binding,
// and the close button's accessible name comes from x-t.aria-label — static template scans would miss/misreport, so use the real runtime.
import { describe, it, expect, afterEach } from 'vitest'
import { bootUno, scanA11y, tick } from '../helpers/axe'

describe('Box axe scan (a11y gate)', () => {
  let box

  afterEach(async () => {
    // Let Alpine's enter-transition timers finish before Vitest tears down jsdom; a timer
    // firing after teardown has no `document` and is reported as an unhandled error.
    await tick(400)
    box?.closeAll()
    box = null
  })

  it('renders an open dialog with zero axe violations', async () => {
    const { Alpine } = await bootUno()
    box = Alpine.store('uno').box

    box.open({ title: 'Dialog title', content: '<p>Dialog body</p>' })
    await tick(150)

    // Precondition assertion: the dialog has actually hydrated and rendered (guards against false green from scanning an empty DOM)
    expect(document.querySelector('[role="dialog"]')).not.toBeNull()

    const results = await scanA11y()
    expect(results).toHaveNoViolations()
  })
})
