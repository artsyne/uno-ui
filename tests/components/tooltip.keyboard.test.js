import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createTooltipStore } from '../../src/components/tooltip/tooltip.store'
import { Uno } from '../../src/core/uno'
import { DomManager } from '../../src/utils/dom'

// Mock dependencies
vi.mock('../../src/core/uno', () => ({
  Uno: {
    getConfig: vi.fn(),
    options: {
      ui: {
        layers: { tooltip: 6000 }
      }
    }
  }
}))

vi.mock('../../src/utils/dom', () => ({
  DomManager: {
    ensureContainer: vi.fn()
  },
  sanitizeHTML: vi.fn((html) => html)
}))

vi.mock('../../src/utils/log', () => ({
  log: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  }
}))

vi.mock('../../src/utils/position', () => ({
  calculatePosition: vi.fn(() => ({
    top: 100,
    left: 200,
    position: 'bottom'
  }))
}))

// Mock Alpine (initTree is skipped via the _x_dataStack marker set by the ensureContainer mock)
const Alpine = {
  store: vi.fn(),
  nextTick: vi.fn((fn) => setTimeout(fn, 0)),
  initTree: vi.fn()
}

// A3 (docs/a11y-design.md): click trigger = popup/disclosure-mode keyboard contract (APG menu-button,
// WCAG 2.1.1 / 2.4.3 / 4.1.2). On open, focus moves to the first focusable element in the popup; Tab closes the popup and leaves
// (focus returns to the trigger, then the browser's default action moves it away — no trap); on close, focus returns to the trigger;
// the trigger exposes aria-haspopup/aria-expanded and is associated with the popup via aria-describedby;
// arrow-key navigation is supported when the popup contains role="menu"; anchor menu items and anchor triggers get synthesized Space
// (Enter is covered by native click). hover/focus-triggered tooltips must not steal or restore focus.
describe('Tooltip keyboard support (A3, click trigger popup)', () => {
  let store
  let trigger

  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    document.body.innerHTML = ''

    Uno.getConfig.mockImplementation((key, opts) => ({
      placement: 'bottom',
      trigger: 'hover',
      offset: 8,
      arrow: true,
      clickOutside: true,
      hxTrigger: 'load',
      ...opts
    }))

    // Put a real container into the DOM (precondition for focus assertions); the _x_dataStack marker skips the store's Alpine.initTree call
    vi.mocked(DomManager.ensureContainer).mockImplementation((id, html) => {
      const container = document.createElement('div')
      container.id = id
      container.innerHTML = html
      container._x_dataStack = []
      document.body.appendChild(container)
      return container
    })

    store = createTooltipStore(Alpine)
    trigger = document.createElement('a')
    trigger.href = '#'
    document.body.appendChild(trigger)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  // Simulate Alpine x-html injecting sanitized content into the popup body
  const injectPopupContent = (html) => {
    document.getElementById('uno-tooltip-body').innerHTML = html
  }

  const openClickPopup = (content) => {
    store.show({ content, trigger: 'click', element: trigger })
    injectPopupContent(content)
    vi.advanceTimersByTime(10)
  }

  it('opens click popup: focus moves into popup and trigger exposes expanded state', () => {
    openClickPopup('<ul role="menu"><li><a href="#" id="menu-edit">Edit</a></li></ul>')

    expect(document.activeElement).toBe(document.getElementById('menu-edit'))
    expect(trigger.getAttribute('aria-haspopup')).toBe('true')
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    expect(trigger.getAttribute('aria-describedby')).toBe('uno-tooltip-content')
  })

  it('hides click popup: focus restores to trigger and expanded state collapses', () => {
    openClickPopup('<ul role="menu"><li><a href="#" id="menu-edit">Edit</a></li></ul>')
    store.hide()

    expect(document.activeElement).toBe(trigger)
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    expect(trigger.getAttribute('aria-describedby')).toBeNull()
  })

  it('hover trigger never moves focus nor mutates aria state', () => {
    store.show({ content: '<p>hint</p>', trigger: 'hover', element: trigger })
    injectPopupContent('<p>hint</p>')
    vi.advanceTimersByTime(10)

    expect(document.activeElement).toBe(document.body)
    expect(trigger.getAttribute('aria-expanded')).toBeNull()

    store.hide()
    expect(document.activeElement).toBe(document.body)
    expect(trigger.getAttribute('aria-expanded')).toBeNull()
  })

  it('arrow keys navigate within role=menu popup', () => {
    openClickPopup(
      '<ul role="menu"><li><a href="#" id="menu-edit">Edit</a></li><li><a href="#" id="menu-del">Delete</a></li></ul>'
    )
    const edit = document.getElementById('menu-edit')
    const del = document.getElementById('menu-del')

    edit.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(document.activeElement).toBe(del)

    del.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))
    expect(document.activeElement).toBe(edit)

    edit.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
    expect(document.activeElement).toBe(del)
  })

  it('anchor trigger synthesizes Space key to close popup (Enter covered by native click)', () => {
    openClickPopup('<ul role="menu"><li><a href="#" id="menu-edit">Edit</a></li></ul>')

    const event = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true })
    trigger.dispatchEvent(event)

    expect(event.defaultPrevented).toBe(true)
    expect(store.visible).toBe(false)
    expect(document.activeElement).toBe(trigger)
  })

  it('Tab closes popup without trapping: default action proceeds from restored trigger', () => {
    openClickPopup('<ul role="menu"><li><a href="#" id="menu-edit">Edit</a></li></ul>')

    const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    document.getElementById('menu-edit').dispatchEvent(event)

    expect(event.defaultPrevented).toBe(false)
    expect(store.visible).toBe(false)
    expect(document.activeElement).toBe(trigger)
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
  })

  it('Shift+Tab also closes popup and leaves', () => {
    openClickPopup('<ul role="menu"><li><a href="#" id="menu-edit">Edit</a></li></ul>')

    const event = new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey: true,
      bubbles: true,
      cancelable: true
    })
    document.getElementById('menu-edit').dispatchEvent(event)

    expect(event.defaultPrevented).toBe(false)
    expect(store.visible).toBe(false)
    expect(document.activeElement).toBe(trigger)
  })

  it('Space on anchor menuitem synthesizes click activation', () => {
    openClickPopup('<ul role="menu"><li><a href="#" id="menu-edit">Edit</a></li></ul>')
    const item = document.getElementById('menu-edit')
    const onClick = vi.fn()
    item.addEventListener('click', onClick)

    const event = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true })
    item.dispatchEvent(event)

    expect(event.defaultPrevented).toBe(true)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('IME composition Escape does not close the popup', () => {
    openClickPopup('<ul role="menu"><li><a href="#" id="menu-edit">Edit</a></li></ul>')
    const event = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true
    })
    Object.defineProperty(event, 'keyCode', { value: 229 })
    window.dispatchEvent(event)
    expect(store.visible).toBe(true)
  })
})
