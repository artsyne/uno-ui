// @vitest-environment jsdom
// Component-level axe gate (docs/a11y-design.md §3.5): the Tooltip popup has zero DOM violations after hydration.
// The popup is rendered at runtime by the global container; ARIA associations (aria-describedby/expanded) are injected by the A3 directive —
// invisible to static template scans, hence real runtime.
import { describe, it, expect } from 'vitest'
import { bootUno, scanA11y, tick } from '../helpers/axe'

describe('Tooltip axe scan (a11y gate)', () => {
  it('renders a click-triggered tooltip with zero axe violations', async () => {
    const { Alpine } = await bootUno()

    document.body.insertAdjacentHTML(
      'beforeend',
      `<button type="button" id="fixture-tt" x-uno-tooltip="{ content: 'Helpful hint', trigger: 'click' }">Help</button>`
    )
    Alpine.initTree(document.getElementById('fixture-tt'))
    await tick()

    document.getElementById('fixture-tt').click()
    await tick(150)

    // Precondition assertion: the popup is actually hydrated and rendered (guards against false-green scans of empty DOM)
    expect(document.querySelector('[role="tooltip"]')).not.toBeNull()

    const results = await scanA11y()
    expect(results).toHaveNoViolations()
  })
})
