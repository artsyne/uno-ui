// @vitest-environment jsdom
// Component-level axe gate (docs/a11y-design.md §3.5): Tabs have zero DOM violations after hydration.
// The fixture uses the project's canonical markup (ul[role=tablist] > li[role=presentation] > a[x-uno-tab]);
// role=tab/aria-selected/aria-controls/roving tabindex are all injected by the directive at runtime —
// completely invisible to static template scans, hence real runtime.
import { describe, it, expect } from 'vitest'
import { bootUno, scanA11y, tick } from '../helpers/axe'

describe('Tab axe scan (a11y gate)', () => {
  it('renders an APG tablist with zero axe violations', async () => {
    const { Alpine } = await bootUno()

    document.body.insertAdjacentHTML(
      'beforeend',
      `
      <ul role="tablist" aria-label="Sections">
        <li role="presentation"><a id="fixture-tab-a" href="#panel-a" x-uno-tab="{ name: 'fixture-a', group: 'axe' }">Tab A</a></li>
        <li role="presentation"><a id="fixture-tab-b" href="#panel-b" x-uno-tab="{ name: 'fixture-b', group: 'axe' }">Tab B</a></li>
      </ul>
      <div id="panel-fixture-a" role="tabpanel" aria-labelledby="fixture-tab-a"><p>Panel A</p></div>
      <div id="panel-fixture-b" role="tabpanel" aria-labelledby="fixture-tab-b" hidden><p>Panel B</p></div>
      `
    )
    Alpine.initTree(document.querySelector('ul[role="tablist"]'))
    await tick()

    // Activate the first tab: verifies the directive's runtime ARIA injection + panel association (guards against false-green scans of empty DOM)
    document.getElementById('fixture-tab-a').click()
    await tick()

    const tabA = document.getElementById('fixture-tab-a')
    expect(tabA.getAttribute('role')).toBe('tab')
    expect(tabA.getAttribute('aria-selected')).toBe('true')
    expect(tabA.getAttribute('aria-controls')).toBe('panel-fixture-a')

    const results = await scanA11y()
    expect(results).toHaveNoViolations()
  })
})
