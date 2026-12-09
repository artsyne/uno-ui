// @vitest-environment jsdom
// Component-level axe gate (docs/a11y-design.md §3.5): Notify items have zero DOM violations after hydration.
// role/aria-live are resolved at runtime by :binding based on type (success→status/polite);
// the close button's accessible name comes from sr-only + x-t — invisible to static template scans, hence real runtime.
import { describe, it, expect } from 'vitest'
import { bootUno, scanA11y, tick } from '../helpers/axe'

describe('Notify axe scan (a11y gate)', () => {
  it('renders a visible notification with zero axe violations', async () => {
    const { Alpine } = await bootUno()
    const notify = Alpine.store('uno').notify

    const opts = { dedupeKey: 'save' }
    const id = notify.success('Saved successfully', opts)
    await tick(150)
    const node = document.querySelector('[data-testid="notify-item"]')
    const live = node.querySelector('[aria-live]')
    const changes = []
    const observer = new MutationObserver((records) => changes.push(...records))
    observer.observe(live, { childList: true, characterData: true, subtree: true })
    expect(notify.success('Saved successfully', opts)).toBe(id)
    await tick(30)
    expect(changes).toHaveLength(0)
    observer.disconnect()
    notify.success('Updated', opts)
    notify.error('Another error')
    await tick(150)
    expect(document.querySelectorAll('[data-testid="notify-item"]')).toHaveLength(2)
    expect(node.textContent).toContain('Updated')
    await tick(150)

    // Precondition assertion: the notify item is actually hydrated and rendered (guards against false-green scans of empty DOM)
    expect(document.querySelector('[data-testid="notify-item"]')).not.toBeNull()

    const results = await scanA11y()
    expect(results).toHaveNoViolations()
  })
})
