import { Uno } from '../../core/uno'
import { calculatePosition } from '../../utils/position'
import { DomManager } from '../../utils/dom'
import { log } from '../../utils/log'
import { sanitizeHTML } from '../../utils/dom'
import { getZIndex } from '../../core/layer'
import { FOCUSABLE_SELECTOR } from '../../utils/a11y'
import { getTooltipTemplate } from './tooltip.template'

// Shared Logic
let rafId = 0
let globalListenersCleanup = null
let sizeObserver = null

// All three triggers (hover/focus/click) link the trigger's aria-describedby to the stable tooltip content id;
// tokens are added/removed individually, preserving the trigger's other existing describedby references
const DESCRIBEDBY_ID = 'uno-tooltip-content'
const addDescribedBy = (el) => {
  const tokens = (el.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean)
  if (!tokens.includes(DESCRIBEDBY_ID)) tokens.push(DESCRIBEDBY_ID)
  el.setAttribute('aria-describedby', tokens.join(' '))
}
const removeDescribedBy = (el) => {
  const tokens = (el.getAttribute('aria-describedby') || '')
    .split(/\s+/)
    .filter((t) => t && t !== DESCRIBEDBY_ID)
  if (tokens.length) el.setAttribute('aria-describedby', tokens.join(' '))
  else el.removeAttribute('aria-describedby')
}

export const createTooltipStore = (Alpine) => {
  const scheduleUpdatePosition = () => {
    if (rafId) return
    if (typeof requestAnimationFrame !== 'function') return
    rafId = requestAnimationFrame(() => {
      rafId = 0
      const store = Alpine.store('uno')?.tooltip
      if (store) store.updatePosition()
    })
  }

  const disconnectSizeObserver = () => {
    if (!sizeObserver) return
    sizeObserver.disconnect()
    sizeObserver = null
  }

  /**
   * Recompute position after the popup's size changes: the width measured at open time is only valid for synchronous content;
   * htmx async content, late-arriving fonts, and text swaps all change width/height. Without recomputation, popups near the viewport edge
   * would still be positioned by the old size and overflow. The instance lives in a module-level closure rather than a store field to avoid being wrapped by Alpine's reactive proxy.
   */
  const observeSize = () => {
    disconnectSizeObserver()
    if (typeof ResizeObserver !== 'function') return
    const el = document.getElementById('uno-tooltip-content')
    if (!el) return
    sizeObserver = new ResizeObserver(() => scheduleUpdatePosition())
    sizeObserver.observe(el)
  }

  const ensureGlobalListeners = () => {
    if (globalListenersCleanup) return
    if (typeof window === 'undefined' || typeof document === 'undefined') return

    const onScroll = () => scheduleUpdatePosition()
    const onResize = () => scheduleUpdatePosition()
    const onKeydown = (e) => {
      if (e.key !== 'Escape' || e.isComposing || e.keyCode === 229) return
      const store = Alpine.store('uno')?.tooltip
      if (!store?.visible) return
      store.hide()
    }
    const onWindowClick = (e) => {
      const store = Alpine.store('uno')?.tooltip
      if (!store?.visible) return
      if (store.triggerMode !== 'click' || store.clickOutside !== true) return

      const t = e.target
      const container = document.getElementById('uno-tooltip-content')

      const insideTrigger = store.triggerEl && store.triggerEl.contains(t)
      const insideTooltip = container && container.contains(t)

      if (!insideTrigger && !insideTooltip) {
        store.hide()
      }
    }

    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onResize)
    window.addEventListener('keydown', onKeydown)
    window.addEventListener('click', onWindowClick)

    globalListenersCleanup = () => {
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('keydown', onKeydown)
      window.removeEventListener('click', onWindowClick)
      globalListenersCleanup = null
    }
  }

  return {
    visible: false,
    content: '',
    placement: 'top',
    top: -9999,
    left: -9999,
    zIndex: getZIndex('TOOLTIP'),
    triggerEl: null,
    triggerMode: 'hover',
    clickOutside: true,
    arrow: true,
    arrowPosition: { top: 0, left: 0 },
    // A3 keyboard bindings (click trigger popup): keydown handlers
    onPopupKeydown: null,
    onTriggerKeydown: null,

    // HTMX support
    hxUrl: null,
    hxHeaders: null,
    hxTrigger: 'load',

    /**
     * Active tooltip ID
     * @type {string|null}
     */
    active: null,

    show(instanceOpts = {}) {
      log.info('Tooltip show called', instanceOpts)
      // When switching triggers quickly (entering B within 300ms of leaving A), cancel A's delayed hide;
      // otherwise the old timer would hide the tooltip B just opened
      this.cancelHide()
      // 4-level merge via Uno.getConfig
      const config = Uno.getConfig('tooltip', instanceOpts)
      log.info('Tooltip resolved config', config)

      // Smart Content Detection: If content is a selector and target is missing, use it as target
      if (!config.target && typeof config.content === 'string' && config.content.startsWith('#')) {
        // Check if element exists to avoid treating "#1" as a selector if it's just text
        // We only support simple ID selectors for this auto-detection
        if (!config.content.includes(' ')) {
          const targetEl = document.querySelector(config.content)
          if (targetEl) {
            config.target = config.content
          }
        }
      }

      this.triggerEl = config.element || this.triggerEl

      // Handle target (selector) for content
      if (config.target) {
        const targetEl = document.querySelector(config.target)
        if (targetEl) {
          this.content = sanitizeHTML(targetEl.innerHTML)
        } else {
          log.warn(`Tooltip target element not found: ${config.target}`)
          this.content = sanitizeHTML(config.content || '')
        }
      } else {
        // Direct content is rendered via x-html — sanitize it exactly like
        // target-sourced content to keep XSS handling consistent with Box.
        this.content = sanitizeHTML(config.content || '')
      }

      this.placement = config.placement
      this.triggerMode = config.trigger
      this.clickOutside = config.clickOutside
      this.offset = config.offset
      this.arrow = config.arrow !== false
      this.zIndex = Uno.options?.ui?.layers?.tooltip || getZIndex('TOOLTIP')

      // HTMX
      this.hxUrl = config.hxUrl
      this.hxHeaders = config.hxHeaders
      this.hxTrigger = config.hxTrigger || 'load'

      this.visible = true
      this.ensureContainer()
      ensureGlobalListeners()
      observeSize()

      // A3: click trigger = popup/disclosure mode (APG menu-button). Expose the trigger's state and associate it with the popup,
      // bind keyboard support (Space synthesis/arrow-key navigation/Tab closes and leaves), and move focus into the popup after render
      // so menu links join the Tab order right after the trigger (WCAG 2.1.1 / 2.4.3 / 4.1.2).
      // hover/focus triggers are pure tooltips: they neither steal focus nor change expanded state, but still link describedby
      // so screen readers announce the tooltip content on focus/hover.
      if (this.triggerEl) {
        addDescribedBy(this.triggerEl)
        if (this.triggerMode === 'click') {
          this.triggerEl.setAttribute('aria-haspopup', 'true')
          this.triggerEl.setAttribute('aria-expanded', 'true')
          this.bindPopupKeyboard()
        }
      }

      // Calculate position next tick to allow rendering
      Alpine.nextTick(() => {
        this.updatePosition()
        this.focusPopupIfNeeded()
      })
    },

    hide() {
      this.cancelHide()
      const trigger = this.triggerEl
      const wasClickMode = this.triggerMode === 'click'
      const container = document.getElementById('uno-tooltip-content')
      const active = document.activeElement
      const focusInPopup = !!container && !!active && container.contains(active)

      this.visible = false
      this.triggerEl = null

      // A3: unbind keyboard handlers and collapse the trigger's state
      if (container && this.onPopupKeydown) {
        container.removeEventListener('keydown', this.onPopupKeydown)
        this.onPopupKeydown = null
      }
      if (trigger && this.onTriggerKeydown) {
        trigger.removeEventListener('keydown', this.onTriggerKeydown)
        this.onTriggerKeydown = null
      }
      if (trigger && trigger.setAttribute) {
        // All trigger modes remove the describedby association (keeping other tokens); click also collapses the expanded state
        removeDescribedBy(trigger)
        if (wasClickMode) trigger.setAttribute('aria-expanded', 'false')
      }

      if (globalListenersCleanup) {
        globalListenersCleanup()
        globalListenersCleanup = null
      }

      disconnectSizeObserver()

      if (rafId) {
        cancelAnimationFrame(rafId)
        rafId = 0
      }

      // A3: restore focus to the trigger when focus was inside the closing popup (Esc/action/Space) or has nowhere to land
      // (outside click on a non-focusable area), so keyboard users do not fall back to body
      if (
        wasClickMode &&
        trigger &&
        typeof trigger.focus === 'function' &&
        (focusInPopup || active === document.body)
      ) {
        trigger.focus()
      }
    },

    /**
     * A3 click-popup keyboard bindings (APG menu-button): Tab closes the popup and leaves (focus is first restored to the trigger,
     * then the browser's default Tab action lands on the element after the trigger; no trap); arrow-key navigation for role=menu content;
     * Space on anchor menu items synthesizes a click (Enter is covered by native click, and button Space is native too);
     * Space on an anchor trigger synthesizes close (only closing needs synthesis; opening is covered by click).
     */
    bindPopupKeyboard() {
      const container = document.getElementById('uno-tooltip-content')
      if (!container) return

      this.onPopupKeydown = (e) => {
        if (e.key === 'Tab') {
          this.hide()
          return
        }
        if (e.key === ' ' || e.key === 'Spacebar') {
          const item = document.activeElement
          if (item && item.tagName === 'A' && container.contains(item)) {
            e.preventDefault()
            item.click()
          }
          return
        }
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return
        if (!container.querySelector('[role="menu"]')) return
        const items = Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR))
        if (items.length === 0) return
        e.preventDefault()
        const idx = items.indexOf(document.activeElement)
        let next = 0
        if (e.key === 'ArrowDown') next = (idx + 1) % items.length
        else if (e.key === 'ArrowUp') next = (idx - 1 + items.length) % items.length
        else if (e.key === 'End') next = items.length - 1
        if (items[next]) items[next].focus()
      }
      container.addEventListener('keydown', this.onPopupKeydown)

      if (this.triggerEl && this.triggerEl.tagName === 'A') {
        this.onTriggerKeydown = (e) => {
          if (e.key !== ' ' && e.key !== 'Spacebar') return
          e.preventDefault()
          if (this.visible && this.triggerEl === e.currentTarget) this.hide()
        }
        this.triggerEl.addEventListener('keydown', this.onTriggerKeydown)
      }
    },

    /**
     * A3 move focus to the first focusable element in the popup so keyboard users land inside the just-opened disclosure content (2.4.3);
     * a no-op when the popup has no focusable content (focus stays on the trigger).
     */
    focusPopupIfNeeded() {
      if (this.triggerMode !== 'click') return
      const container = document.getElementById('uno-tooltip-content')
      if (!container || container.contains(document.activeElement)) return
      const first = container.querySelector(FOCUSABLE_SELECTOR)
      if (first) first.focus()
    },

    cancelHide() {
      if (this.hideTimeout) {
        clearTimeout(this.hideTimeout)
        this.hideTimeout = null
      }
    },

    scheduleHide(delay = 300) {
      if (this.triggerMode === 'click') return
      this.cancelHide()
      this.hideTimeout = setTimeout(() => {
        this.hide()
      }, delay)
    },

    /**
     * Resolve the offset used by the next positioning pass.
     *
     * A number is used as-is. A function is invoked on every positioning pass
     * (open, scroll, resize, size change) with the live geometry, so callers can
     * derive the gap instead of freezing it at trigger time — breakpoint switches
     * and layout changes then stay correct while the popup is open. A throwing or
     * non-numeric result falls back to the default gap rather than breaking the
     * popup.
     *
     * @param {HTMLElement} tooltipEl - The popup element being positioned
     * @returns {number|undefined} Pixels between trigger and popup
     */
    resolveOffset(tooltipEl) {
      if (typeof this.offset !== 'function') return this.offset
      try {
        const value = this.offset({
          triggerEl: this.triggerEl,
          tooltipEl,
          placement: this.placement
        })
        return typeof value === 'number' && Number.isFinite(value) ? value : undefined
      } catch (error) {
        log.warn('[Uno] tooltip offset() threw, falling back to the default gap', error)
        return undefined
      }
    },

    updatePosition() {
      if (!this.visible || !this.triggerEl) return

      const tooltipEl = document.getElementById('uno-tooltip-content')
      if (!tooltipEl) return

      const pos = calculatePosition(this.triggerEl, tooltipEl, this.placement, {
        offset: this.resolveOffset(tooltipEl)
      })

      this.top = pos.top
      this.left = pos.left
      // calculatePosition() returns `{ top, left, position }` — keep the
      // previous placement as fallback so a missing field never wipes state.
      this.placement = pos.position || this.placement // Update placement if flipped

      // calculatePosition() always returns an arrow anchor relative to the
      // tooltip box; visibility is controlled by `x-show="...tooltip.arrow"`.
      if (pos.arrow) {
        this.arrowPosition = pos.arrow
      }
    },

    ensureContainer() {
      const id = 'uno-tooltip-manager'
      if (document.getElementById(id)) return
      const zBase = Uno.options?.ui?.layers?.tooltip || getZIndex('TOOLTIP')

      const template = getTooltipTemplate()

      DomManager.ensureContainer(id, template, {
        'x-data': '{}',
        style: `position: absolute; top: 0; left: 0; width: 0; height: 0; z-index: ${zBase};`
      })

      // Init tree if needed
      const el = document.getElementById(id)
      if (el && Alpine && !el._x_dataStack) {
        Alpine.initTree(el)
      }
    }
  }
}
