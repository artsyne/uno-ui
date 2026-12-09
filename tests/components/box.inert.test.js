import { describe, it, expect, vi, beforeEach } from 'vitest'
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

// The modal top layer isolates the page background (body children outside the dialog manager) with native
// inert, so Tab/programmatic focus cannot escape in any engine; on close only nodes inerted by this component
// are restored, while nodes the app already made inert stay as they were. Covers empty state, non-modal, stacking, closeAll and opener/background removal.
describe('Box background inert isolation', () => {
  let boxStore
  let mockStore

  beforeEach(() => {
    vi.clearAllMocks()
    mockStore = {}
    Alpine.store.mockImplementation((name, value) => {
      if (value) mockStore[name] = value
      return mockStore[name]
    })
    Alpine.store('uno', { box: createBoxStore(Alpine) })
    boxStore = Alpine.store('uno').box
    document.body.innerHTML = `
      <header id="hdr"><button id="opener">open</button></header>
      <main id="app"><input id="bg-input"></main>
      <div id="uno-box-manager"></div>
    `
  })

  const manager = () => document.getElementById('uno-box-manager')
  const addDialog = (id, { modal = true, isOpen = true } = {}) => {
    const el = document.createElement('div')
    el.id = 'uno-box-outer-container' + id
    el.innerHTML = '<button class="dlg-btn">ok</button>'
    manager().appendChild(el)
    boxStore.items.push({ id, isOpen, modal })
    return el
  }

  it('模态顶层 → 背景 body 子节点 inert，管理器除外', () => {
    document.body.insertAdjacentHTML(
      'beforeend',
      '<div id="uno-notify-container"></div><div data-uno-live></div>'
    )
    addDialog('A')
    boxStore.syncUnderlayInert()
    expect(document.getElementById('hdr').hasAttribute('inert')).toBe(true)
    expect(document.getElementById('app').hasAttribute('inert')).toBe(true)
    for (const live of document.querySelectorAll('#uno-notify-container, [data-uno-live]')) {
      expect(live.hasAttribute('inert')).toBe(false)
    }
    expect(manager().hasAttribute('inert')).toBe(false)
  })

  it('modal top layer → pre-existing tooltip manager stays interactive', () => {
    // The tooltip container is created lazily on first show: it does not exist
    // yet when a dialog first opens, but is already attached to body on reopen.
    // If background isolation inerts it, the popup renders but every click and
    // focus attempt fails (emoji menu dying after dialog reopen).
    document.body.insertAdjacentHTML(
      'beforeend',
      '<div id="uno-tooltip-manager"></div>'
    )
    addDialog('A')
    boxStore.syncUnderlayInert()
    expect(
      document.getElementById('uno-tooltip-manager').hasAttribute('inert')
    ).toBe(false)
    boxStore.items.length = 0
    boxStore.syncUnderlayInert()
    expect(
      document.getElementById('uno-tooltip-manager').hasAttribute('inert')
    ).toBe(false)
  })

  it('关闭后恢复背景，且保留应用原本 inert 的节点', () => {
    const pre = document.createElement('aside')
    pre.id = 'pre'
    pre.setAttribute('inert', '')
    document.body.appendChild(pre)

    addDialog('A')
    boxStore.syncUnderlayInert()
    expect(document.getElementById('hdr').hasAttribute('inert')).toBe(true)

    boxStore.items.length = 0
    boxStore.syncUnderlayInert()
    expect(document.getElementById('hdr').hasAttribute('inert')).toBe(false)
    expect(document.getElementById('app').hasAttribute('inert')).toBe(false)
    // App-set inert is not tracked by this component and stays unchanged on restore
    expect(pre.hasAttribute('inert')).toBe(true)
  })

  it('非模态顶层 → 背景不隔离', () => {
    addDialog('A', { modal: false })
    boxStore.syncUnderlayInert()
    expect(document.getElementById('hdr').hasAttribute('inert')).toBe(false)
    expect(document.getElementById('app').hasAttribute('inert')).toBe(false)
  })

  it('叠层 → 下层弹窗 inert+aria-hidden，背景持续隔离直至最后一层关闭', () => {
    const a = addDialog('A')
    addDialog('B')
    boxStore.syncUnderlayInert()
    expect(a.hasAttribute('inert')).toBe(true)
    expect(a.getAttribute('aria-hidden')).toBe('true')
    expect(document.getElementById('uno-box-outer-containerB').hasAttribute('inert')).toBe(false)
    expect(document.getElementById('app').hasAttribute('inert')).toBe(true)

    // Close top layer B: A becomes topmost, its inert is released, background stays isolated
    boxStore.items.find((i) => i.id === 'B').isOpen = false
    boxStore.syncUnderlayInert()
    expect(a.hasAttribute('inert')).toBe(false)
    expect(a.hasAttribute('aria-hidden')).toBe(false)
    expect(document.getElementById('app').hasAttribute('inert')).toBe(true)

    // Close A: background restored
    boxStore.items.find((i) => i.id === 'A').isOpen = false
    boxStore.syncUnderlayInert()
    expect(document.getElementById('app').hasAttribute('inert')).toBe(false)
  })

  it('closeAll → 恢复背景 inert 原状态', () => {
    addDialog('A')
    boxStore.syncUnderlayInert()
    expect(document.getElementById('app').hasAttribute('inert')).toBe(true)
    boxStore.closeAll()
    expect(boxStore.items).toEqual([])
    expect(document.getElementById('app').hasAttribute('inert')).toBe(false)
  })

  it('空态同步无副作用；背景节点销毁后恢复不抛错', () => {
    // Empty state: no nodes tracked, sync is a no-op
    boxStore.syncUnderlayInert()
    expect(document.getElementById('hdr').hasAttribute('inert')).toBe(false)

    addDialog('A')
    boxStore.syncUnderlayInert()
    // Simulate the background node containing the opener being destroyed externally (htmx swap/navigation)
    document.getElementById('hdr').remove()
    boxStore.items.length = 0
    expect(() => boxStore.syncUnderlayInert()).not.toThrow()
    expect(document.getElementById('app').hasAttribute('inert')).toBe(false)
  })
})
