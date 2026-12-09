import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createBoxStore } from '../../src/components/box/box.store'
import { Uno } from '../../src/core/uno'

// Mock dependencies
vi.mock('../../src/core/uno', () => ({
  Uno: {
    getConfig: vi.fn(),
    getStyle: vi.fn((comp, key) => `${comp}-${key}`),
    dom: {
      ensureContainer: vi.fn(() => document.createElement('div')),
      sanitize: vi.fn((html) => html.replace(/<script[^>]*>.*?<\/script>/gi, ''))
    },
    options: {
      ui: {
        layers: { box: 5000 }
      }
    }
  }
}))

// Mock Alpine
const Alpine = {
  store: vi.fn(),
  nextTick: vi.fn((fn) => setTimeout(fn, 0)),
  initTree: vi.fn()
}

// B5 (docs/a11y-design.md): after Box closes, focus returns to the opener (2.4.3); lower layers of
// stacked dialogs get inert + aria-hidden (screen readers must not reach the underlay). The existing scheduleAutoFocus contract is unchanged.
describe('Box focus restore & multilayer inert (B5)', () => {
  let boxStore
  let mockStore

  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    document.body.innerHTML = ''

    mockStore = {}
    Alpine.store.mockImplementation((name, value) => {
      if (value) {
        mockStore[name] = value
        if (value.box?.init) value.box.init()
      }
      return mockStore[name]
    })

    Uno.getConfig.mockImplementation((key, opts) => ({
      defaultWidth: 400,
      defaultPosition: 'center',
      okText: 'OK',
      cancelText: 'Cancel',
      closeOnEsc: false,
      closeOnOverlayClick: false,
      ...opts
    }))

    Alpine.store('uno', { box: createBoxStore(Alpine) })
    boxStore = Alpine.store('uno').box
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  // Simulate the render layer producing the box container (rendered by the Alpine template in real apps).
  // The ID must match the :id binding in box.template.js (uno-box-outer-container{id});
  // drift from the template would silently break the store's selector queries. The container is mounted
  // inside #uno-box-manager, same as production — background inert isolation treats the manager as the
  // dialog overlay root; only body children outside the manager count as background.
  const mountBoxContainer = (item, innerHtml = '') => {
    let manager = document.getElementById('uno-box-manager')
    if (!manager) {
      manager = document.createElement('div')
      manager.id = 'uno-box-manager'
      document.body.appendChild(manager)
    }
    const el = document.createElement('div')
    el.id = 'uno-box-outer-container' + item.id
    el.innerHTML = innerHtml
    manager.appendChild(el)
    return el
  }

  it('open records opener and close restores focus to it', () => {
    const opener = document.createElement('button')
    opener.textContent = 'open'
    document.body.appendChild(opener)
    opener.focus()

    const item = boxStore.open({ content: '<p>body</p>' })
    expect(item.opener).toBe(opener)

    const el = mountBoxContainer(item, '<button id="ok-in-box">OK</button>')
    vi.advanceTimersByTime(10)
    document.getElementById('ok-in-box').focus()

    item.close()
    expect(document.activeElement).toBe(opener)

    vi.advanceTimersByTime(400)
    expect(boxStore.items.length).toBe(0)
  })

  it('close leaves outside focus untouched', () => {
    const opener = document.createElement('button')
    const outside = document.createElement('button')
    document.body.appendChild(opener)
    document.body.appendChild(outside)
    opener.focus()

    const item = boxStore.open({ content: '<p>body</p>' })
    mountBoxContainer(item)
    vi.advanceTimersByTime(10)
    outside.focus()

    item.close()
    expect(document.activeElement).toBe(outside)
    vi.advanceTimersByTime(400)
  })

  it('multilayer: underlay box gets inert + aria-hidden, released when top closes', () => {
    const itemA = boxStore.open({ content: '<p>a</p>' })
    const elA = mountBoxContainer(itemA)
    vi.advanceTimersByTime(10)
    expect(elA.hasAttribute('inert')).toBe(false)

    const itemB = boxStore.open({ content: '<p>b</p>' })
    const elB = mountBoxContainer(itemB)
    vi.advanceTimersByTime(10)

    expect(elA.getAttribute('aria-hidden')).toBe('true')
    expect(elA.hasAttribute('inert')).toBe(true)
    expect(elB.hasAttribute('inert')).toBe(false)

    itemB.close()
    vi.advanceTimersByTime(400)

    expect(elA.getAttribute('aria-hidden')).toBeNull()
    expect(elA.hasAttribute('inert')).toBe(false)
  })

  it('deferred initial autofocus does not steal focus after the box closed', () => {
    const opener = document.createElement('button')
    document.body.appendChild(opener)
    opener.focus()

    const item = boxStore.open({ content: '<p>body</p>' })
    // The render layer produces the outer dialog and the inner trap container (scheduleAutoFocus targets the latter)
    const outer = mountBoxContainer(item, '<button id="in-box">x</button>')
    const inner = document.createElement('div')
    inner.id = 'uno-box-container' + item.id
    inner.setAttribute('tabindex', '-1')
    outer.appendChild(inner)

    // Let openNow (nextTick) set isOpen=true first, while the double-rAF initial autofocus has not run yet
    vi.advanceTimersByTime(1)
    expect(item.isOpen).toBe(true)

    // Close before the deferred initial autofocus runs: focus has already been restored to the opener
    document.getElementById('in-box').focus()
    item.close()
    expect(document.activeElement).toBe(opener)

    // The deferred run fires only now; item.isOpen=false must abort and never steal focus back into the container about to be removed
    vi.advanceTimersByTime(50)
    expect(document.activeElement).toBe(opener)
    vi.advanceTimersByTime(400)
  })

  it('multilayer: closing the top restores focus to its opener inside the underlay', () => {
    const openerA = document.createElement('button')
    document.body.appendChild(openerA)
    openerA.focus()

    // Underlay A: provides the button inside it that opens B (i.e. B's opener)
    const itemA = boxStore.open({ content: '<p>a</p>' })
    mountBoxContainer(itemA, '<button id="opener-b">open b</button>')
    vi.advanceTimersByTime(10)

    const openerB = document.getElementById('opener-b')
    openerB.focus()
    const itemB = boxStore.open({ content: '<p>b</p>' })
    mountBoxContainer(itemB, '<button id="close-in-b">close</button>')
    vi.advanceTimersByTime(10)

    const elA = document.getElementById('uno-box-outer-container' + itemA.id)
    expect(elA.hasAttribute('inert')).toBe(true)

    // Focus is inside the top layer (simulates closing after clicking B's close button)
    document.getElementById('close-in-b').focus()
    itemB.close()

    // The underlay's inert must be released first (otherwise the opener is not focusable), then focus is restored to B's opener
    expect(elA.hasAttribute('inert')).toBe(false)
    expect(document.activeElement).toBe(openerB)

    vi.advanceTimersByTime(400)
  })
})
