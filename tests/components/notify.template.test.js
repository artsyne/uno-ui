import { describe, it, expect, vi } from 'vitest'
import { getNotifyTemplate } from '../../src/components/notify/notify.template'

// getNotifyTemplate returns a plain string; getZIndex is only used by getProgressTemplate,
// so core/layer is mocked here to isolate module import side effects.
vi.mock('../../src/core/layer', () => ({
  getZIndex: vi.fn(() => 5000)
}))

describe('Notify Template', () => {
  it('should localize close button label via i18n instead of hardcoding (B7)', () => {
    const template = getNotifyTemplate()
    // The sr-only close label is localized via x-t (reusing uno's existing box.close), not hardcoded "Close"
    expect(template).toContain('x-t="box.close"')
    expect(template).not.toContain('<span class="sr-only">Close</span>')
  })

  // B7: making all success-type notifications assertive would interrupt current speech; politeness scales by type —
  // error/warning keep alert+assertive, success/info downgrade to status+polite.
  it('should scale politeness by type: success/info polite status, error/warning assertive alert (B7)', () => {
    const template = getNotifyTemplate()
    expect(template).toContain(
      "item.type === 'error' || item.type === 'warning' ? 'assertive' : 'polite'"
    )
    expect(template).toContain(
      "item.type === 'error' || item.type === 'warning' ? 'alert' : 'status'"
    )
    expect(template).not.toContain('aria-live="assertive"')
  })

  // hover/focus pauses auto-close; the live region sits on the message text and the close button stays outside it,
  // so the action control is not re-announced with each update.
  it('wires hover/focus pause-resume and keeps the live region on the message text', () => {
    const template = getNotifyTemplate()
    expect(template).toContain("@mouseenter=\"$store.uno.notify.pause(item.id, 'hover')\"")
    expect(template).toContain("@mouseleave=\"$store.uno.notify.resume(item.id, 'hover')\"")
    expect(template).toContain("@focusin=\"$store.uno.notify.pause(item.id, 'focus')\"")
    expect(template).toContain('$store.uno.notify.resume(item.id, \'focus\')')
    // The message text carries the live binding; the close button sits outside it (sibling closeWrap)
    expect(template).toContain('x-text="item.message"')
    expect(template).toContain('x-t="box.close"')
  })
})
