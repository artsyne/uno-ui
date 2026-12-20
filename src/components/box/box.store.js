import { Uno } from '../../core/uno'
import { getFlexAlignmentClass } from '../../utils/position'
import { getZIndex } from '../../core/layer'
import { getBoxTemplate } from './box.template'

export const createBoxStore = (Alpine) => ({
  items: [],

  /**
   * Dialog stack management
   * @type {Array}
   */
  stack: [],

  // Track background nodes this component made inert; on close only restore these nodes, preserving the app's original inert state.
  _backgroundInert: new Set(),

  // Inline style state captured while a modal locks document scrolling; null when unlocked.
  _scrollLock: null,

  // ============================================================
  // Public API - Convenience Methods
  // ============================================================

  /**
   * Show an alert dialog
   * @param {string} message - Alert message
   * @param {object} options - Additional options
   * @returns {object} Box item instance
   */
  alert(message, options = {}) {
    const opts = typeof options === 'string' ? { title: options } : options
    return this.open('dialog', {
      content: message,
      showOkButton: true,
      ...opts
    })
  },

  /**
   * Show a confirm dialog
   * @param {string} message - Confirmation message
   * @param {object} options - Additional options. User-supplied onOk/onCancel/onClose
   *   callbacks are composed with (not replacing) the Promise resolver: the promise
   *   resolves true on OK / false otherwise. Like handleOk, an onOk returning false
   *   (or resolving to false) keeps the dialog open and the promise pending.
   * @returns {Promise<boolean>} Resolves true if OK, false otherwise
   */
  confirm(message, options = {}) {
    return new Promise((resolve) => {
      const { onOk, onCancel, onClose, ...rest } = options
      this.open('confirm', {
        ...rest,
        content: message,
        onOk: () => {
          const result = typeof onOk === 'function' ? onOk() : undefined
          if (result === false) return false // Keep open, promise stays pending
          if (result instanceof Promise) {
            return result.then((value) => {
              if (value === false) return false
              resolve(true)
              return undefined
            })
          }
          resolve(true)
          return undefined
        },
        onCancel: () => {
          if (typeof onCancel === 'function') onCancel()
          resolve(false)
        },
        onClose: () => {
          if (typeof onClose === 'function') onClose()
          resolve(false) // Closing without choice = cancel (no-op if already resolved)
        }
      })
    })
  },

  /**
   * Show a prompt dialog
   * @param {string} message - Prompt message
   * @param {string} defaultValue - Default input value
   * @param {object} options - Additional options. User-supplied onOk/onCancel are
   *   composed with the Promise resolver (see confirm()); onOk returning false
   *   keeps the dialog open and the promise pending.
   * @returns {Promise<string|null>} Resolves with input value or null
   */
  prompt(message, defaultValue = '', options = {}) {
    return new Promise((resolve) => {
      const { onOk, onCancel, ...rest } = options
      const id = 'prompt-' + Math.random().toString(36).slice(2, 11)
      const wrapperClass = Uno.getStyle('box', 'promptWrapper')
      const textClass = Uno.getStyle('box', 'promptText')
      const inputClass = Uno.getStyle('box', 'promptInput')

      // Escape HTML in message and defaultValue for security
      const escapedMessage = Uno.dom.sanitize(message)
      const escapedDefaultValue = Uno.dom.sanitize(defaultValue)

      // The visible label is the prompt text itself (label[for] associates it with the input); screen readers and sighted users share the same name
      const content = `
        <div class="${wrapperClass}">
          <label for="${id}" class="block ${textClass}">${escapedMessage}</label>
          <input id="${id}" type="text" class="${inputClass}" value="${escapedDefaultValue}">
        </div>
      `
      this.open('confirm', {
        ...rest,
        title: rest.title || Alpine.store('i18n')?.t?.('box.prompt') || 'Prompt',
        content,
        _isTrustedPrompt: true, // Internal flag for prompt content
        onOk: () => {
          const result = typeof onOk === 'function' ? onOk() : undefined
          if (result === false) return false // Keep open, promise stays pending
          if (result instanceof Promise) {
            return result.then((value) => {
              if (value === false) return false
              const input = document.getElementById(id)
              resolve(input ? input.value : null)
              return undefined
            })
          }
          const input = document.getElementById(id)
          resolve(input ? input.value : null)
          return undefined
        },
        onCancel: () => {
          if (typeof onCancel === 'function') onCancel()
          resolve(null)
        }
      })
    })
  },

  /**
   * Show a dialog (alias for open)
   * @param {object} options - Dialog options
   * @returns {object} Box item instance
   */
  dialog(options = {}) {
    return this.open('dialog', options)
  },

  // ============================================================
  // Core Methods
  // ============================================================

  /**
   * Open a box dialog
   * Uses 4-level configuration merge: Plugin Defaults -> Global -> Plugin Config -> Instance
   * @param {string|object} typeOrOpts - Type string or options object
   * @param {object} opts - Options if first arg is type
   * @returns {object} Box item instance
   */
  open(typeOrOpts, opts = {}) {
    let type = 'dialog'
    let instanceOpts = opts

    if (typeof typeOrOpts === 'object') {
      instanceOpts = typeOrOpts
      type = instanceOpts.type || 'dialog'
    } else {
      type = typeOrOpts
    }

    // 4-level configuration merge via Uno.getConfig
    const config = Uno.getConfig('box', instanceOpts)

    const id = config.boxId || Math.random().toString(36).slice(2, 10)

    // Determine button visibility based on type
    let showOkButton = config.showOkButton
    let showCancelButton = config.showCancelButton

    if (type === 'confirm') {
      showOkButton = showOkButton !== false
      showCancelButton = showCancelButton !== false
    } else if (type === 'dialog') {
      showOkButton = showOkButton || false
      showCancelButton = showCancelButton || false
    }

    const item = {
      id,
      type,
      title: config.title || '',
      // id of an external/in-content title element (aria-labelledby takes precedence over title and the generic fallback name),
      // lets dialogs whose title lives in async content (e.g. reading dialogs) reference the real title without displaying it twice
      labelledBy: config.labelledBy || '',
      content: config._isTrustedPrompt
        ? config.content || ''
        : Uno.dom.sanitize(config.content || ''),
      // Security: Always sanitize content (trustedHTML removed)
      // Exception: Internal prompt content is pre-escaped
      _isTrustedPrompt: config._isTrustedPrompt || false,
      width:
        config.width !== undefined
          ? config.width
          : config.widthClass
            ? undefined
            : config.defaultWidth || 400,
      height:
        config.height !== undefined ? config.height : config.heightClass ? undefined : undefined,
      widthClass: config.widthClass,
      heightClass: config.heightClass,
      containerClass: config.containerClass,
      fill: config.fill === true,
      autoFocus: config.autoFocus !== undefined ? config.autoFocus : true,
      position: config.position || config.defaultPosition || 'center',
      modal: config.modal !== undefined ? config.modal : true,
      closeOnEsc: config.closeOnEsc !== undefined ? config.closeOnEsc : false,
      closeOnOverlayClick:
        config.closeOnOverlayClick !== undefined ? config.closeOnOverlayClick : false,
      showCloseButton: config.showCloseButton !== undefined ? config.showCloseButton : true,
      showOkButton,
      showCancelButton,
      okText: config.okText || 'OK',
      cancelText: config.cancelText || 'Cancel',
      okButtonClass: config.okButtonClass,
      cancelButtonClass: config.cancelButtonClass,
      extraButtons: Array.isArray(config.extraButtons) ? config.extraButtons : [],
      // Optional id for an externally managed, live footer status region; consumers update its text.
      footerStatusId: config.footerStatusId || '',
      onOk: config.onOk,
      onCancel: config.onCancel,
      onBeforeClose: config.onBeforeClose,
      onClose: config.onClose,
      onContentLoad: config.onContentLoad,
      hxUrl: config.hxUrl,
      hxMethod: config.hxMethod || 'GET',
      hxHeaders: config.hxHeaders,
      hxTrigger: config.hxTrigger || 'load',

      // B5: record the opener for focus restoration on close (2.4.3)
      opener: typeof document !== 'undefined' ? document.activeElement : null,

      // Internal state - start closed to trigger animation
      isOpen: false,
      _closing: false,

      /**
       * B5 focus restoration: restore focus to the opener while focus is still inside this box
       * (OK/Cancel/close button) or has nowhere to land (body); never steal focus already taken over externally (e.g. a new dialog or page navigation).
       * The container anchor must match the :id binding in box.template.js (uno-box-outer-container{id},
       * the role="dialog" element) — drift from the template makes the contains check always false.
       */
      restoreFocus() {
        const opener = this.opener
        if (!opener || opener === document.body || !opener.isConnected) return
        const el = document.getElementById('uno-box-outer-container' + this.id)
        const active = document.activeElement
        const focusInBox = !!el && !!active && el.contains(active)
        if (focusInBox || active === document.body) opener.focus()
      },

      /**
       * Close this box dialog
       */
      close() {
        this._closing = true
        // Execute onBeforeClose callback
        if (this.onBeforeClose) {
          this.onBeforeClose()
        }

        this.isOpen = false
        // B5: recompute underlay inert first (stacked dialogs), then restore focus — the order must not be reversed:
        // if the opener sits inside an underlay dialog, focus() fails silently while that underlay is still inert
        const store = Alpine.store('uno')?.box
        if (store) store.syncUnderlayInert()
        this.restoreFocus()

        // Use transitionend for precise timing instead of hardcoded timeout
        const el =
          typeof document !== 'undefined'
            ? document.getElementById('uno-box-outer-container' + this.id)
            : null

        const cleanup = () => {
          const store = Alpine.store('uno')?.box
          if (store) {
            store.remove(this.id)
          }
          if (this.onClose) this.onClose()
        }

        if (!el) {
          cleanup()
          return
        }

        let resolved = false
        const onEnd = (e) => {
          // Ignore bubbling events from children
          if (e && e.target !== el) return
          if (resolved) return
          resolved = true
          el.removeEventListener('transitionend', onEnd)
          cleanup()
        }

        el.addEventListener('transitionend', onEnd)
        // Safety fallback in case transition doesn't fire (e.g. hidden/detached)
        setTimeout(onEnd, 350)
      }
    }

    this.items.push(item)
    this.ensureContainer()

    // Note: Alpine(v3) reactivity is based on Proxy.
    // We must access the "reactive proxy object" via this.items to modify fields,
    // otherwise assigning to the original item object won't trigger view updates
    // (causing box fail to open or animation not working).
    const reactiveItem = this.items[this.items.length - 1]

    const openNow = () => {
      // A fast rejected content request can close the box before Alpine opens it.
      if (reactiveItem._closing) return
      reactiveItem.isOpen = true

      this.scheduleAutoFocus(reactiveItem, Alpine)
      // B5: once the new dialog is on top, mark underlay dialogs inert + aria-hidden
      this.syncUnderlayInert()
    }

    if (Alpine && typeof Alpine.nextTick === 'function') {
      Alpine.nextTick(openNow)
    }

    return reactiveItem
  },

  /**
   * Handle extra button click
   * Supports synchronous and asynchronous onClick callbacks, consistent with handleOk
   * @param {object} item - Box item
   * @param {object} btn - Extra button config
   */
  async handleExtraButton(item, btn) {
    if (!item || !btn?.onClick) return

    const result = btn.onClick(item)

    if (result instanceof Promise) {
      const value = await result
      if (value !== false) {
        item.close()
      }
    } else if (result !== false) {
      item.close()
    }
  },

  /**
   * Handle OK button click
   * Supports synchronous and asynchronous onOk callbacks
   * @param {object} item - Box item
   */
  async handleOk(item) {
    if (!item) return

    if (item.onOk) {
      // Handle both sync and async return values
      const result = item.onOk()

      // If promise, wait for it
      if (result instanceof Promise) {
        const value = await result
        if (value !== false) {
          item.close()
        }
      }
      // If sync value
      else if (result !== false) {
        item.close()
      }
    } else {
      // No onOk handler, just close
      item.close()
    }
  },

  /**
   * Close a specific box by ID
   * @param {string} id - Box ID
   */
  close(id) {
    const item = this.items.find((i) => i.id === id)
    if (item) {
      item.close()
    }
  },

  /**
   * Remove a box from the items array
   * @param {string} id - Box ID
   */
  remove(id) {
    const index = this.items.findIndex((i) => i.id === id)
    if (index !== -1) {
      this.items.splice(index, 1)
      // B5: recompute underlay inert state after the topmost item is removed
      this.syncUnderlayInert()
    }
  },

  /**
   * Esc is consumed only by the topmost open instance; underlay dialogs do not close along with it.
   * Topmost detection uses the same criteria as syncUnderlayInert (items order + isOpen).
   */
  isTopmost(item) {
    const open = this.items.filter((i) => i.isOpen)
    return open.length > 0 && open[open.length - 1] === item
  },

  /**
   * The overlay and full-screen wrapper intercept the background only while an open modal dialog exists;
   * during non-modal display the background stays clickable (the template releases the wrapper's pointer-events accordingly).
   */
  hasModalOpen() {
    return this.items.some((i) => i.isOpen && i.modal !== false)
  },

  /**
   * B5 stacked dialogs: only the topmost is interactive/perceivable; underlays get inert + aria-hidden
   * so screen readers and the keyboard cannot reach through to lower layers (the existing scheduleAutoFocus contract is unchanged).
   * When the topmost is non-modal, the background and underlays stay interactive; no inert isolation.
   * With a modal topmost, the page background is additionally isolated via native inert, preventing focus escape in any engine.
   */
  syncUnderlayInert() {
    if (typeof document === 'undefined') return
    const openItems = this.items.filter((i) => i.isOpen)
    const topModal = openItems.length > 0 && openItems[openItems.length - 1].modal !== false
    openItems.forEach((it, idx) => {
      const el = document.getElementById('uno-box-outer-container' + it.id)
      if (!el) return
      const underlay = topModal && idx < openItems.length - 1
      el.toggleAttribute('inert', underlay)
      if (underlay) el.setAttribute('aria-hidden', 'true')
      else el.removeAttribute('aria-hidden')
    })
    this.syncBackgroundInert(topModal)
    this.syncBodyScrollLock(topModal)
  },

  /**
   * With a modal topmost, use native inert to isolate body children other than the dialog
   * manager (#uno-box-manager). inert removes nodes from both the focus order and the accessibility tree, so the background cannot be reached by Tab or programmatic focus,
   * without relying on hand-written Tab candidate filtering to prevent escape. On close (topmost non-modal or no dialogs), only nodes
   * this component made inert are restored; nodes the app already marked inert keep their original state.
   * @param {boolean} topModal - whether the current topmost dialog is modal
   */
  syncBackgroundInert(topModal) {
    if (!document.body) return
    const tracked = this._backgroundInert
    if (!topModal) {
      tracked.forEach((el) => el.removeAttribute('inert'))
      tracked.clear()
      return
    }
    const manager = document.getElementById('uno-box-manager')
    Array.from(document.body.children).forEach((el) => {
      // The manager hosts active dialogs and must never be inert. Notify and
      // tooltip are Uno's own overlays layered above Box and must stay
      // interactive while a modal is open: the tooltip container is created
      // lazily on first show, so it already exists when a dialog reopens —
      // inerring it would leave the popup visible but dead to clicks and
      // focus. Nodes already inert (including app-set ones) are skipped to
      // preserve their original state.
      if (
        el === manager ||
        el.matches('#uno-notify-container, #uno-tooltip-manager, [data-uno-live]') ||
        el.hasAttribute('inert')
      )
        return
      el.setAttribute('inert', '')
      tracked.add(el)
    })
  },

  /**
   * Modal dialogs lock the document behind the overlay. `overflow: hidden` alone is not
   * reliable on iOS Safari, so the body is temporarily fixed at its scroll offset and the
   * original scroll position is restored when the last modal closes. Nested dialogs keep
   * one lock; non-modal dialogs never lock scrolling.
   * @param {boolean} topModal - whether the current topmost dialog is modal
   */
  syncBodyScrollLock(topModal) {
    if (typeof document === 'undefined' || !document.body) return
    const body = document.body
    const root = document.documentElement

    if (!topModal) {
      const lock = this._scrollLock
      if (!lock) return
      this._scrollLock = null
      body.style.position = lock.position
      body.style.top = lock.top
      body.style.left = lock.left
      body.style.right = lock.right
      body.style.width = lock.width
      body.style.overflow = lock.overflow
      body.style.paddingRight = lock.paddingRight
      root.style.overflow = lock.rootOverflow
      if (
        (lock.scrollX || lock.scrollY) &&
        typeof window !== 'undefined' &&
        typeof window.scrollTo === 'function'
      ) {
        window.scrollTo(lock.scrollX, lock.scrollY)
      }
      return
    }

    if (this._scrollLock) return
    const scrollX = typeof window !== 'undefined' ? window.scrollX || window.pageXOffset || 0 : 0
    const scrollY = typeof window !== 'undefined' ? window.scrollY || window.pageYOffset || 0 : 0
    const view = typeof document.defaultView !== 'undefined' ? document.defaultView : null
    const scrollbarWidth =
      view && root && typeof view.innerWidth === 'number'
        ? Math.max(0, view.innerWidth - root.clientWidth)
        : 0
    const computedPadding = parseFloat(view?.getComputedStyle?.(body).paddingRight || '0') || 0

    this._scrollLock = {
      scrollX,
      scrollY,
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      right: body.style.right,
      width: body.style.width,
      overflow: body.style.overflow,
      paddingRight: body.style.paddingRight,
      rootOverflow: root.style.overflow
    }

    body.style.position = 'fixed'
    body.style.top = `-${scrollY}px`
    body.style.left = '0'
    body.style.right = '0'
    body.style.width = '100%'
    body.style.overflow = 'hidden'
    root.style.overflow = 'hidden'
    if (scrollbarWidth > 0) {
      body.style.paddingRight = `${computedPadding + scrollbarWidth}px`
    }
  },

  /**
   * Close all open boxes
   */
  closeAll() {
    this.items.forEach((item) => {
      if (item.onBeforeClose) item.onBeforeClose()
      if (item.onClose) item.onClose()
    })
    this.items = []
    // Restore the background's original inert state after clearing (closeAll does not go through the per-item close sync path)
    this.syncUnderlayInert()
  },

  /**
   * Get position CSS classes for 9-point grid
   * @param {string} position - Position name
   * @returns {string} CSS classes
   */
  getPositionClasses(position) {
    return getFlexAlignmentClass(position)
  },

  /**
   * Handle HTMX content load completion
   * @param {HTMLElement} el - Content element
   * @param {object} item - Box item
   */
  onHtmxContentLoaded(el, item) {
    if (item.onContentLoad && typeof item.onContentLoad === 'function') {
      item.onContentLoad(el)
    }
    // Re-initialize Alpine components in loaded content
    if (window.Alpine && window.Alpine.initTree) {
      window.Alpine.initTree(el)
    }

    this.scheduleAutoFocus(item, window.Alpine)
  },

  scheduleAutoFocus(item, alpine) {
    const containerId = 'uno-box-container' + item.id
    const run = () => {
      // The deferred initial focus may run after the dialog has already closed (nextTick + double rAF);
      // focusing the neutral target then would override the opener focus restored by close(),
      // and the container's subsequent removal would drop focus to body, so bail out once closed.
      if (!item.isOpen) return
      const container = document.getElementById(containerId)
      if (!container) return
      // APG initial-focus policy: prefer the first inputable element when
      // autoFocus is on; otherwise fall through to the neutral target so
      // focus never lands on chrome controls (e.g. the floating close
      // button, which Safari rings on script focus).
      if (item.autoFocus && this.focusFirstInput(container)) return
      this.focusNeutralTarget(container, item)
    }
    const defer = (fn) => {
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => requestAnimationFrame(fn))
      } else {
        setTimeout(fn, 0)
      }
    }
    if (alpine && typeof alpine.nextTick === 'function') {
      alpine.nextTick(() => defer(run))
    } else {
      defer(run)
    }
  },

  /**
   * Focus the first input element in the container
   * @param {HTMLElement} container - Container element
   * @returns {boolean} True if an element was focused
   */
  focusFirstInput(container) {
    if (!container) return false

    // Selectors for input fields (excluding buttons, hidden, disabled, readonly)
    const selector = [
      'input:not([type="hidden"]):not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="image"]):not([disabled]):not([readonly])',
      'textarea:not([disabled]):not([readonly])',
      'select:not([disabled]):not([readonly])'
    ].join(',')

    const inputs = container.querySelectorAll(selector)

    // Visibility by ancestor walk: offsetParent is unreliable in WebKit
    // (null inside position:fixed dialog wrappers), so never consult it here.
    const isVisible = (node) => {
      for (let el = node; el && el.nodeType === 1; el = el.parentElement) {
        const style = window.getComputedStyle(el)
        if (style.display === 'none' || style.visibility === 'hidden') return false
      }
      return true
    }

    // Find first visible input
    for (const input of inputs) {
      if (isVisible(input)) {
        input.focus()
        return true
      }
    }
    return false
  },

  /**
   * Focus the dialog's neutral target (WAI-ARIA APG dialog pattern):
   * the title heading when present, otherwise the container itself.
   * Keeps initial focus off chrome controls such as the close button.
   * @param {HTMLElement} container - Container element
   * @param {object} item - Box item
   * @returns {boolean} True if a neutral target was focused
   */
  focusNeutralTarget(container, item) {
    if (!container) return false
    // Never steal focus the user has already placed inside the dialog
    if (container.contains(document.activeElement)) return false

    const title = item && item.title ? document.getElementById('uno-box-title-' + item.id) : null
    const target = title && container.contains(title) ? title : container
    // Programmatic focus target must be focusable (template sets tabindex)
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1')
    target.focus({ preventScroll: true })
    return true
  },

  /**
   * Ensure the box container exists in the DOM
   */
  ensureContainer() {
    const id = 'uno-box-manager'
    const existing = typeof document !== 'undefined' && document.getElementById(id)

    if (existing) {
      if (Alpine && typeof Alpine.initTree === 'function' && !existing._x_dataStack) {
        Alpine.initTree(existing)
      }
      return existing
    }

    const zBase = Uno.options?.ui?.layers?.box || getZIndex('BOX')

    const attributes = {
      'x-data': '{}',
      class: 'relative',
      style: `z-index: ${zBase};`,
      'x-show': '$store.uno.box.items.length > 0',
      'x-cloak': '' // Hide until Alpine is ready
    }

    const template = getBoxTemplate()

    const container = Uno.dom.ensureContainer(id, template, attributes)
    if (container && Alpine && typeof Alpine.initTree === 'function') {
      Alpine.initTree(container)
    }
    return container
  }
})
