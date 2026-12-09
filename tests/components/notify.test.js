import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import createNotify from '../../src/components/notify'
import { Uno } from '../../src/core/uno'
import { log } from '../../src/utils/log'
import { DomManager } from '../../src/utils/dom'

// Mock dependencies
vi.mock('../../src/core/uno', () => ({
  Uno: {
    getConfig: vi.fn(),
    registerPluginDefaults: vi.fn(),
    getStyle: vi.fn((comp, key) => `${comp}-${key}`), // Mock style class
    options: {
      ui: {
        layers: { notifyBase: 5000 }
      }
    }
  }
}))

vi.mock('../../src/utils/log', () => ({
  log: {
    info: vi.fn(),
    error: vi.fn()
  }
}))

vi.mock('../../src/utils/dom', () => ({
  DomManager: {
    ensureContainer: vi.fn(() => document.createElement('div'))
  }
}))

// Mock Alpine
const Alpine = {
  store: vi.fn(),
  directive: vi.fn(),
  initTree: vi.fn()
}

describe('Notify Component', () => {
  let notifyStore
  let mockStore // Helper to simulate Alpine store registry

  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()

    // Reset store mock
    mockStore = {}
    Alpine.store.mockImplementation((name, value) => {
      if (value) {
        mockStore[name] = value
        if (value.init) value.init()
      }
      return mockStore[name]
    })

    // Setup Uno.getConfig mock default behavior
    Uno.getConfig.mockImplementation((key, opts) => ({
      ...opts
    }))

    // Initialize component
    createNotify(Alpine)
    notifyStore = mockStore.uno.notify
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('refreshes transient hits and preserves a persistent upgrade', () => {
    const opts = { dedupeKey: 'save', duration: 100 }
    const id = notifyStore.error('Failed', opts)
    expect(notifyStore.error('Retry failed', opts)).toBe(id)
    vi.advanceTimersByTime(7999)
    expect(notifyStore._findNotificationById(id).isVisible).toBe(true)
    vi.advanceTimersByTime(1)
    expect(notifyStore._findNotificationById(id).isVisible).toBe(false)
    const replacement = notifyStore.error('Failed', opts)
    expect(replacement).not.toBe(id)
    notifyStore.error('Failed', { ...opts, duration: 0 })
    expect(notifyStore.error('Failed', opts)).toBe(replacement)
    vi.advanceTimersByTime(9000)
    expect(notifyStore._findNotificationById(replacement).duration).toBe(0)
    expect(notifyStore._findNotificationById(replacement).isVisible).toBe(true)
  })

  it('limits transient notifications independently in each position', () => {
    const opts = { maxVisible: 1 }
    const persistent = notifyStore.error('Failed', opts)
    const first = notifyStore.success('First', opts)
    const other = notifyStore.success('Other', { ...opts, position: 'bottom-left' })
    const last = notifyStore.success('Last', opts)
    expect(notifyStore._findNotificationById(first).isVisible).toBe(false)
    for (const id of [persistent, other, last]) {
      expect(notifyStore._findNotificationById(id).isVisible).toBe(true)
    }
  })

  it('returns focus to the top open dialog after the last toast closes', () => {
    const id = notifyStore.error('Failed')
    mockStore.uno.box = {
      items: [
        { id: 'a', isOpen: true },
        { id: 'b', isOpen: false }
      ]
    }
    document.body.innerHTML =
      '<div id="uno-box-content-a"></div><div data-testid="notify-item" data-id="' +
      id +
      '"><button>Close</button></div>'
    document.querySelector('button').focus()
    notifyStore.remove(id)
    expect(document.activeElement.id).toBe('uno-box-content-a')
    document.body.replaceChildren()
  })

  it('should register store under uno namespace', () => {
    expect(Alpine.store).toHaveBeenCalledWith(
      'uno',
      expect.objectContaining({ notify: expect.any(Object) })
    )
    expect(notifyStore).toBeDefined()
  })

  it('should NOT initialize container on init', () => {
    expect(DomManager.ensureContainer).not.toHaveBeenCalled()
  })

  it('should initialize container on show', () => {
    notifyStore.show('Test')
    expect(DomManager.ensureContainer).toHaveBeenCalled()

    // Verify template contains correct HTMX init logic
    const templateCall = DomManager.ensureContainer.mock.calls.find(
      (call) => call[0] === 'uno-notify-container'
    )
    expect(templateCall).toBeDefined()
    const templateHtml = templateCall[1]
    expect(templateHtml).toContain('htmx.process($el)')
    expect(templateHtml).toContain("$el.setAttribute('hx-get', item.hxUrl)")
    expect(templateHtml).toContain('@htmx:beforeRequest.stop')
    expect(templateHtml).toContain('@htmx:afterRequest.stop')
    expect(templateHtml).toContain('@htmx:afterSwap.stop')
    expect(templateHtml).toContain('@htmx:responseError.stop')
  })

  describe('show()', () => {
    it('should add notification to correct group', () => {
      const id = notifyStore.show('Test Message', { position: 'top-left' })

      expect(notifyStore.groups['top-left']).toHaveLength(1)
      expect(notifyStore.groups['top-left'][0]).toMatchObject({
        id,
        message: 'Test Message',
        position: 'top-left'
      })
    })

    it('should default to top-right if position not specified', () => {
      notifyStore.show('Default Pos')
      expect(notifyStore.groups['top-right']).toHaveLength(1)
    })

    it('should handle auto-dismiss', () => {
      const id = notifyStore.show('Auto Dismiss', { duration: 1000 })

      expect(notifyStore.groups['top-right']).toHaveLength(1)

      vi.advanceTimersByTime(1000)

      // Should set isVisible to false first (template binds x-show to isVisible)
      expect(notifyStore.groups['top-right'][0].isVisible).toBe(false)

      // Then remove after transition (300ms)
      vi.advanceTimersByTime(300)
      expect(notifyStore.groups['top-right']).toHaveLength(0)
    })

    it('should support i18n translation', () => {
      // Mock i18n store
      mockStore.i18n = {
        t: vi.fn((key) => `Translated ${key}`)
      }

      notifyStore.show('hello')
      expect(notifyStore.groups['top-right'][0].message).toBe('Translated hello')
    })
  })

  describe('remove()', () => {
    it('should remove notification by id', () => {
      const id = notifyStore.show('To Remove')
      expect(notifyStore.groups['top-right']).toHaveLength(1)

      notifyStore.remove(id)

      // Should set isVisible false immediately — the template binds x-show to
      // `item.isVisible`, so writing `visible` would never trigger the leave
      // transition (regression coverage).
      expect(notifyStore.groups['top-right'][0].isVisible).toBe(false)

      // And remove after delay
      vi.advanceTimersByTime(300)
      expect(notifyStore.groups['top-right']).toHaveLength(0)
    })
  })

  describe('Progress API', () => {
    it('should expose beginProgress/endProgress for external progress tracking', () => {
      const spyStart = vi.spyOn(notifyStore, 'startProgress')
      const spyStop = vi.spyOn(notifyStore, 'stopProgress')

      notifyStore.beginProgress()
      expect(spyStart).toHaveBeenCalledTimes(1)
      expect(notifyStore.progressRequests).toBe(1)

      notifyStore.beginProgress()
      // Progress bar only starts on the first concurrent request
      expect(spyStart).toHaveBeenCalledTimes(1)
      expect(notifyStore.progressRequests).toBe(2)

      notifyStore.endProgress()
      expect(spyStop).not.toHaveBeenCalled()
      expect(notifyStore.progressRequests).toBe(1)

      notifyStore.endProgress()
      expect(spyStop).toHaveBeenCalledTimes(1)
      expect(notifyStore.progressRequests).toBe(0)
    })

    it('should tolerate endProgress calls without a matching beginProgress', () => {
      expect(() => notifyStore.endProgress()).not.toThrow()
      expect(notifyStore.progressRequests).toBe(0)
    })
  })

  describe('Convenience Methods', () => {
    it('should support success/error/warning/info shortcuts', () => {
      notifyStore.success('Success')
      expect(notifyStore.groups['top-right'][0].type).toBe('success')

      notifyStore.error('Error')
      expect(notifyStore.groups['top-right'][1].type).toBe('error')
    })
  })

  describe('HTMX Integration', () => {
    it('should auto-manage progress for hxUrl requests', () => {
      const item1 = {}
      const item2 = {}

      const spyStartProgress = vi.spyOn(notifyStore, 'startProgress')
      const spyStopProgress = vi.spyOn(notifyStore, 'stopProgress')

      notifyStore._onHtmxBegin(item1)
      expect(spyStartProgress).toHaveBeenCalledTimes(1)
      expect(notifyStore.progressRequests).toBe(1)

      notifyStore._onHtmxBegin(item2)
      expect(spyStartProgress).toHaveBeenCalledTimes(1) // Should only call once for first request
      expect(notifyStore.progressRequests).toBe(2)

      notifyStore._onHtmxEnd(item1)
      expect(spyStopProgress).toHaveBeenCalledTimes(0) // Should not stop until all requests finish
      expect(notifyStore.progressRequests).toBe(1)

      notifyStore._onHtmxEnd(item2)
      expect(spyStopProgress).toHaveBeenCalledTimes(1) // Should stop when all requests finish
      expect(notifyStore.progressRequests).toBe(0)
    })

    it('should keep progress visible until all hxUrl requests finish', () => {
      const item1 = {}
      const item2 = {}

      const spyStartProgress = vi.spyOn(notifyStore, 'startProgress')
      const spyStopProgress = vi.spyOn(notifyStore, 'stopProgress')

      notifyStore._onHtmxBegin(item1)
      notifyStore._onHtmxBegin(item2)
      expect(spyStartProgress).toHaveBeenCalledTimes(1)
      expect(notifyStore.progressRequests).toBe(2)

      notifyStore._onHtmxEnd(item1)
      expect(spyStopProgress).toHaveBeenCalledTimes(0)
      expect(notifyStore.progressRequests).toBe(1)

      notifyStore._onHtmxEnd(item2)
      expect(spyStopProgress).toHaveBeenCalledTimes(1)
      expect(notifyStore.progressRequests).toBe(0)
    })

    it('should handle onContentLoaded', () => {
      const el = document.createElement('div')
      const item = { onContentLoad: vi.fn() }

      // Mock window.Alpine
      window.Alpine = { initTree: vi.fn() }

      notifyStore.onContentLoaded(el, item)

      expect(item.onContentLoad).toHaveBeenCalledWith(el)
      expect(window.Alpine.initTree).toHaveBeenCalledWith(el)
    })

    it('should handle onHtmxError', () => {
      const item = { onError: vi.fn() }
      const error = { status: 500 }

      // Spy on store.error to ensure it calls show error
      const spyError = vi.spyOn(notifyStore, 'error')

      notifyStore.onHtmxError(error, item)

      expect(spyError).toHaveBeenCalled()
      expect(item.onError).toHaveBeenCalledWith(error)
    })
  })

  describe('Directive', () => {
    it('should register uno-notify directive', () => {
      expect(Alpine.directive).toHaveBeenCalledWith('uno-notify', expect.any(Function))
    })

    // Testing the directive handler logic would require simulating the Alpine directive callback
    // which is complex to mock perfectly, but we can verify registration.
  })

  // Critical errors are persistent by default; timed feedback pauses on hover/focus and keeps the remaining time;
  // closing a focused notification hands focus over to another notification's action button.
  describe('Dismiss timer & persistence', () => {
    it('keeps error notifications persistent by default', () => {
      const id = notifyStore.error('boom')
      expect(notifyStore.groups['top-right'][0].duration).toBe(0)
      vi.advanceTimersByTime(10000)
      expect(notifyStore.groups['top-right'][0].isVisible).toBe(true)
      expect(notifyStore._findNotificationById(id)).not.toBeNull()
    })

    it('honors an explicit duration on error', () => {
      notifyStore.error('boom', { duration: 1000 })
      vi.advanceTimersByTime(1000)
      expect(notifyStore.groups['top-right'][0].isVisible).toBe(false)
    })

    it('pauses on hover and resumes with the remaining time, not a reset', () => {
      const id = notifyStore.show('read me', { duration: 1000 })
      vi.advanceTimersByTime(400)
      notifyStore.pause(id, 'hover')
      // Staying paused far beyond the original duration must not dismiss it
      vi.advanceTimersByTime(5000)
      expect(notifyStore.groups['top-right'][0].isVisible).toBe(true)
      notifyStore.resume(id, 'hover')
      // 600ms remaining: still visible at 599ms, dismissed 1ms later
      vi.advanceTimersByTime(599)
      expect(notifyStore.groups['top-right'][0].isVisible).toBe(true)
      vi.advanceTimersByTime(1)
      expect(notifyStore.groups['top-right'][0].isVisible).toBe(false)
    })

    it('resumes only after both hover and focus pauses clear', () => {
      const id = notifyStore.show('read me', { duration: 1000 })
      notifyStore.pause(id, 'hover')
      notifyStore.pause(id, 'focus')
      notifyStore.resume(id, 'hover')
      vi.advanceTimersByTime(2000)
      expect(notifyStore.groups['top-right'][0].isVisible).toBe(true)
      notifyStore.resume(id, 'focus')
      vi.advanceTimersByTime(1000)
      expect(notifyStore.groups['top-right'][0].isVisible).toBe(false)
    })

    it('hands focus to another notification when closing the focused one', () => {
      const id1 = notifyStore.show('first', { duration: 0 })
      notifyStore.show('second', { duration: 0 })
      const mk = (id) => {
        const wrap = document.createElement('div')
        wrap.setAttribute('data-id', String(id))
        wrap.setAttribute('data-testid', 'notify-item')
        const btn = document.createElement('button')
        wrap.appendChild(btn)
        document.body.appendChild(wrap)
        return btn
      }
      const b1 = mk(id1)
      const b2 = mk(id1 + 1)
      b1.focus()
      notifyStore.remove(id1)
      expect(document.activeElement).toBe(b2)
      document.body.innerHTML = ''
    })
  })
})
