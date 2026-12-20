// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createBoxStore } from '../../src/components/box/box.store'

vi.mock('../../src/core/uno', () => ({
  Uno: {
    getConfig: vi.fn(() => ({})),
    getStyle: vi.fn((comp, key) => `${comp}-${key}`),
    dom: { ensureContainer: vi.fn(() => document.createElement('div')) },
    options: { ui: { layers: { box: 5000 } } }
  }
}))

const Alpine = {
  store: vi.fn(),
  nextTick: vi.fn((fn) => setTimeout(fn, 0)),
  initTree: vi.fn()
}

describe('Box modal body scroll lock', () => {
  let boxStore
  let mockStore
  let scrollTo

  beforeEach(() => {
    vi.clearAllMocks()
    mockStore = {}
    Alpine.store.mockImplementation((name, value) => {
      if (value) mockStore[name] = value
      return mockStore[name]
    })
    Alpine.store('uno', { box: createBoxStore(Alpine) })
    boxStore = Alpine.store('uno').box
    document.body.innerHTML = ''
    document.body.setAttribute('style', 'padding-right: 5px')
    document.documentElement.removeAttribute('style')
    Object.defineProperty(document.documentElement, 'clientWidth', {
      configurable: true,
      value: 1000
    })
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      value: 1024
    })
    Object.defineProperty(window, 'scrollX', {
      configurable: true,
      value: 30
    })
    Object.defineProperty(window, 'scrollY', {
      configurable: true,
      value: 120
    })
    scrollTo = vi.fn()
    window.scrollTo = scrollTo
  })

  afterEach(() => {
    delete document.documentElement.clientWidth
    delete window.innerWidth
    delete window.scrollX
    delete window.scrollY
  })

  const setOpen = (open) => {
    boxStore.items = open ? [{ id: 'A', isOpen: true, modal: true }] : []
    boxStore.syncUnderlayInert()
  }

  it('locks the body at its scroll offset, compensates the scrollbar and restores on close', () => {
    setOpen(true)
    expect(document.body.style.position).toBe('fixed')
    expect(document.body.style.top).toBe('-120px')
    expect(document.body.style.left).toBe('0px')
    expect(document.body.style.right).toBe('0px')
    expect(document.body.style.width).toBe('100%')
    expect(document.body.style.overflow).toBe('hidden')
    expect(document.body.style.paddingRight).toBe('29px')
    expect(document.documentElement.style.overflow).toBe('hidden')

    setOpen(false)
    expect(document.body.style.position).toBe('')
    expect(document.body.style.top).toBe('')
    expect(document.body.style.left).toBe('')
    expect(document.body.style.right).toBe('')
    expect(document.body.style.width).toBe('')
    expect(document.body.style.overflow).toBe('')
    expect(document.body.style.paddingRight).toBe('5px')
    expect(document.documentElement.style.overflow).toBe('')
    expect(scrollTo).toHaveBeenCalledWith(30, 120)
  })

  it('keeps one lock across stacked dialogs and does not lock for non-modal dialogs', () => {
    setOpen(true)
    boxStore.items.push({ id: 'B', isOpen: true, modal: true })
    boxStore.syncUnderlayInert()
    expect(document.body.style.position).toBe('fixed')

    boxStore.items[1].isOpen = false
    boxStore.syncUnderlayInert()
    expect(document.body.style.position).toBe('fixed')

    setOpen(false)
    boxStore.items = [{ id: 'N', isOpen: true, modal: false }]
    boxStore.syncUnderlayInert()
    expect(document.body.style.position).toBe('')
  })

  it('closeAll restores the scroll lock', () => {
    setOpen(true)
    boxStore.closeAll()
    expect(document.body.style.position).toBe('')
    expect(document.documentElement.style.overflow).toBe('')
    expect(scrollTo).toHaveBeenCalledWith(30, 120)
  })
})
