/**
 * Uno - Core Instance
 *
 * Manages plugins, initialization, and global configuration.
 *
 * @module uno.core.instance
 * @version 0.10.2
 */

import Alpine from 'alpinejs'
import { log } from '../utils/log'
import { once } from '../utils/dom'
import { extractXhr, getResponseInfo } from '../utils/htmx-compat'
import { mergeDeep } from '../utils/object'
import { Z_INDEX } from './layer'

/**
 * UnoInstance class.
 * Central hub for Uno UI, managing plugins, configuration, and HTMX integration.
 */
export class UnoInstance {
  /**
   * Create an UnoInstance.
   *
   * @param {Object} [options={}] - Global configuration options
   */
  constructor(options = {}) {
    this.version = '0.10.2'
    this.options = options
    this.pluginDefaults = {} // New: Plugin default configuration storage
    this.plugins = []
    this.initialized = false
    this._preInitConfig = {} // Store config set before initialization
    this._htmxRequestHandlers = []
    this._htmxActiveXhrs = typeof WeakSet === 'function' ? new WeakSet() : null
    this.htmx = {
      /**
       * Check if HTMX is available.
       * @returns {boolean} True if HTMX is loaded and available
       */
      available: () => typeof window !== 'undefined' && typeof window.htmx?.ajax === 'function',

      /**
       * Wrapper for htmx.ajax.
       *
       * @param {string} method - HTTP method (GET, POST, etc.)
       * @param {string} url - The URL to request
       * @param {Object} [ajaxOptions={}] - HTMX ajax options
       * @returns {Promise} Promise resolving to the result
       */
      ajax: (method, url, ajaxOptions = {}) => {
        if (typeof window === 'undefined' || typeof window.htmx?.ajax !== 'function') {
          return Promise.reject(new Error('htmx.ajax is not available'))
        }
        return window.htmx.ajax(method, url, ajaxOptions)
      },

      /**
       * Fetch an HTML fragment without inserting it into the DOM.
       * Useful for getting content to display in a modal or tooltip.
       *
       * @param {string} method - HTTP method
       * @param {string} url - The URL to request
       * @param {Object} [ajaxOptions={}] - HTMX ajax options
       * @returns {Promise<string>} The HTML fragment string
       */
      fragment: async (method, url, ajaxOptions = {}) => {
        if (typeof document === 'undefined') throw new Error('document is not available')
        const target = document.createElement('div')
        // Detached element to prevent immediate script execution
        // We intercept beforeSwap to get the content without inserting it
        let responseText = ''
        const onBeforeSwap = (evt) => {
          evt.preventDefault() // Prevent HTMX from inserting content
          responseText = evt.detail.serverResponse
          evt.detail.shouldSwap = false
        }
        target.addEventListener('htmx:beforeSwap', onBeforeSwap)

        try {
          // No need to append to document.body for htmx.ajax to work with explicit target
          const swap = ajaxOptions.swap || 'innerHTML'
          await this.htmx.ajax(method, url, { ...ajaxOptions, target, swap })
          return responseText
        } catch (error) {
          // Ensure errors are properly logged and reported
          log.error('HTMX fragment fetch failed:', { method, url, error })
          throw error // Re-throw to allow caller to handle
        } finally {
          target.removeEventListener('htmx:beforeSwap', onBeforeSwap)
          target.remove()
        }
      },

      /**
       * Register handlers for HTMX request lifecycle events.
       *
       * @param {Object} handlers - The handlers object
       * @param {Function} [handlers.start] - Called when a request starts
       * @param {Function} [handlers.end] - Called when a request ends (success, error, or timeout)
       */
      onRequest: (handlers = {}) => {
        if (!handlers || typeof handlers !== 'object') return
        this._htmxRequestHandlers.push(handlers)

        if (typeof window === 'undefined' || typeof document === 'undefined') return
        if (!window.htmx) return

        if (!once(document, 'uno:htmx:request-hooks')) return

        // XHR handle identifies each HTMX request.
        const getXhr = extractXhr
        const callEach = (name, event) => {
          for (const h of this._htmxRequestHandlers) {
            const fn = h?.[name]
            if (typeof fn === 'function') {
              try {
                fn(event)
              } catch (e) {
                log.error('Uno.htmx.onRequest handler failed', e)
              }
            }
          }
        }

        const begin = (event) => {
          const xhr = getXhr(event)
          if (xhr && this._htmxActiveXhrs) {
            if (this._htmxActiveXhrs.has(xhr)) return
            this._htmxActiveXhrs.add(xhr)
          }
          callEach('start', event)
        }

        const end = (event) => {
          const xhr = getXhr(event)
          if (xhr && this._htmxActiveXhrs) {
            if (!this._htmxActiveXhrs.has(xhr)) return
            this._htmxActiveXhrs.delete(xhr)
          }
          callEach('end', event)
        }

        document.addEventListener('htmx:beforeRequest', begin)
        document.addEventListener('htmx:afterRequest', end)
        document.addEventListener('htmx:responseError', end)
        document.addEventListener('htmx:sendError', end)
        document.addEventListener('htmx:timeout', end)

        document.addEventListener('htmx:xhr:progress', (event) => callEach('progress', event))
      },

      /**
       * Bind notify component to HTMX events.
       * Automatically shows notifications for HTMX requests:
       * - Shows progress bar during active requests
       * - Shows success notification after successful requests
       * - Shows error notification on failed requests
       *
       * @param {Object} [options={}] - Configuration options
       * @param {boolean} [options.showSuccess=true] - Show success notification after successful requests
       * @param {boolean} [options.showError=true] - Show error notification on failed requests
       * @param {boolean} [options.showProgress=true] - Show progress bar during requests
       * @param {string} [options.successMessage='Operation completed'] - Success message template
       * @param {string} [options.errorMessage='Operation failed'] - Error message template
       */
      bindNotifyToHtmx: (options = {}) => {
        const {
          showSuccess = true,
          showError = true,
          showProgress = true,
          successMessage = 'Operation completed',
          errorMessage = 'Operation failed'
        } = options

        // 'this' here refers to the UnoInstance because htmx object methods
        // are defined using arrow function syntax in the constructor,
        // which binds 'this' to the instance
        const self = this

        // Ensure document is available
        if (typeof document === 'undefined') {
          log.warn('bindNotifyToHtmx: document is not available')
          return
        }

        // Check if HTMX is available
        if (!self.htmx.available()) {
          log.warn('bindNotifyToHtmx: HTMX is not available')
          return
        }

        // Get notify store
        const getNotifyStore = () => {
          if (typeof window !== 'undefined' && window.Alpine) {
            return window.Alpine.store('uno')?.notify
          }
          return null
        }

        // Track active requests for progress bar
        let activeRequests = 0

        // Handle request start
        const handleRequestStart = (event) => {
          activeRequests++
          if (showProgress) {
            const notify = getNotifyStore()
            if (notify && typeof notify.startProgress === 'function') {
              notify.startProgress()
            }
          }
        }

        // Handle request end (success)
        const handleRequestSuccess = (event) => {
          activeRequests = Math.max(0, activeRequests - 1)
          if (showProgress && activeRequests === 0) {
            const notify = getNotifyStore()
            if (notify && typeof notify.stopProgress === 'function') {
              notify.stopProgress()
            }
          }

          if (showSuccess) {
            // Check for server-sent success indicator in headers
            const info = getResponseInfo(event)
            const isError = info?.status >= 400

            if (!isError) {
              const notify = getNotifyStore()
              if (notify && typeof notify.success === 'function') {
                // Check for X-Notify-Message header
                let message = successMessage
                const customMessage = info?.header('X-Notify-Message')
                if (customMessage) {
                  message = customMessage
                }
                // Only show if not suppressed
                const suppress = info?.header('X-Notify-Suppress')
                if (!suppress) {
                  notify.success(message)
                }
              }
            }
          }
        }

        // Handle request error
        const handleRequestError = (event) => {
          activeRequests = Math.max(0, activeRequests - 1)
          if (showProgress && activeRequests === 0) {
            const notify = getNotifyStore()
            if (notify && typeof notify.stopProgress === 'function') {
              notify.stopProgress()
            }
          }

          if (showError) {
            const notify = getNotifyStore()
            if (notify && typeof notify.error === 'function') {
              // Check for server-sent error message
              const info = getResponseInfo(event)
              let message = errorMessage
              const customMessage = info?.header('X-Notify-Error')
              if (customMessage) {
                message = customMessage
              }
              notify.error(message)
            }
          }
        }

        // Register event listeners (only once)
        if (!once(document, 'uno:htmx:bind-notify')) {
          return
        }

        document.addEventListener('htmx:beforeRequest', handleRequestStart)
        document.addEventListener('htmx:afterRequest', handleRequestSuccess)
        document.addEventListener('htmx:responseError', handleRequestError)
        document.addEventListener('htmx:sendError', handleRequestError)
        document.addEventListener('htmx:timeout', handleRequestError)

        log.debug('bindNotifyToHtmx: HTMX events bound to notify')
      }
    }
    const base = 'rounded-lg shadow-md border border-gray-200 dark:border-gray-700'

    const defaultOptions = {
      debug: false,
      csp: {
        nonce: null // For Content Security Policy
      },
      onError: null, // Custom error handler
      plugins: {},
      ui: {
        base,
        layers: { box: Z_INDEX.BOX, tooltip: Z_INDEX.TOOLTIP, notify: Z_INDEX.NOTIFY },
        box: {
          overlay: 'fixed inset-0 bg-gray-500/75 transition-opacity',
          dialogWrapper: 'fixed inset-0 z-10 w-screen overflow-y-auto overscroll-contain',
          itemWrapper: 'flex min-h-full p-4 text-center sm:p-0 pointer-events-none',
          container:
            'relative transform overflow-hidden {base} bg-white dark:bg-gray-900 text-start shadow-xl transition-all sm:my-8 sm:w-full sm:max-w-lg flex flex-col max-h-[calc(100dvh-2rem)] sm:max-h-[calc(100dvh-4rem)] pointer-events-auto outline-none',
          // fill mode: default height when height/heightClass is not specified; dvh excludes the mobile address bar,
          // phones subtract itemWrapper p-4, sm and up subtract container my-8
          containerFill: 'h-[calc(100dvh-2rem)] sm:h-[min(85dvh,56rem)]',
          cancelBtn:
            'mt-3 inline-flex w-full justify-center rounded-md bg-white px-3 py-2 text-sm font-semibold text-gray-900 shadow-sm ring-1 ring-inset ring-gray-300 hover:bg-gray-50 sm:mt-0 sm:w-auto',
          extraBtn:
            'mt-3 inline-flex w-full justify-center rounded-md bg-white px-3 py-2 text-sm font-normal text-gray-700 hover:bg-gray-50 sm:mt-0 sm:w-auto',
          okBtn:
            'inline-flex w-full justify-center rounded-md bg-blue-600 px-3 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-500 sm:ms-3 sm:w-auto',
          title: 'text-base font-semibold leading-6 text-gray-900 dark:text-slate-200',
          // Target size (D5, WCAG 2.5.8): p-1 makes the icon hit area 28×28; -m-1 offsets the absolute-positioning shift
          // Non-text contrast (E7, WCAG 1.4.11): light slate-500 (hover slate-600);
          // dark pairing slate-400/300
          closeBtnFloating:
            'absolute top-2 end-2 z-10 p-1 -m-1 text-slate-500 hover:text-slate-600 dark:text-slate-400 dark:hover:text-slate-300 focus:outline-none',
          closeIconSmall: 'h-5 w-5',
          content:
            'px-4 pb-4 pt-5 sm:p-6 sm:pb-4 overflow-auto flex-1 text-slate-600 dark:text-slate-300',
          // fill mode: the content area and body container pass remaining height down layer by layer so loaded content can fill it with flex-1
          contentFill: 'flex flex-col min-h-0',
          bodyFill: 'flex-1 min-h-0 flex flex-col',
          loadingWrap: 'flex justify-center items-center h-full',
          spinner: 'animate-spin h-8 w-8 text-blue-500',
          footer:
            'bg-gray-50 px-4 py-3 sm:flex sm:flex-row-reverse sm:px-6 border-t border-slate-200 dark:border-slate-700 dark:bg-slate-800',
          footerStatus:
            'order-first w-full text-start text-xs leading-5 text-gray-500 dark:text-gray-400 sm:order-last sm:me-auto sm:w-auto sm:self-center',
          promptWrapper: 'space-y-3',
          promptText: 'text-slate-700 dark:text-slate-200',
          promptInput:
            'w-full px-3 py-2 border rounded focus:ring-2 focus:ring-blue-500 outline-none'
        },
        notify: {
          container: 'fixed flex gap-2 p-4 pointer-events-none',
          item: 'pointer-events-auto max-w-[calc(100vw-2rem)] overflow-hidden {base}',
          content: 'p-4',
          row: 'flex items-start',
          iconWrap: 'flex-shrink-0',
          textWrap: 'ms-3 min-w-0 flex-1 pt-0.5',
          text: 'text-sm font-medium text-gray-900 dark:text-slate-100 break-words',
          closeWrap: 'ms-4 flex flex-shrink-0',
          // Target size (D5, WCAG 2.5.8): p-1 makes the icon hit area 28×28; -m-1 offsets the inline footprint
          closeBtn:
            'inline-flex rounded-md p-1 -m-1 text-gray-500 hover:text-gray-700 hover:bg-black/5 dark:text-slate-400 dark:hover:text-slate-200 dark:hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-indigo-500',
          closeIcon: 'h-5 w-5',
          progressWrap:
            'fixed top-0 start-0 end-0 h-1 bg-gray-200 dark:bg-gray-700 pointer-events-none',
          progressBar:
            'h-full bg-gradient-to-r from-blue-500 to-indigo-600 shadow-sm shadow-blue-500/50 rtl:bg-gradient-to-l',
          types: {
            success: 'bg-green-100 dark:bg-green-950',
            error: 'bg-red-100 dark:bg-red-950',
            warning: 'bg-yellow-100 dark:bg-yellow-950',
            info: 'bg-blue-100 dark:bg-blue-950'
          },
          icons: {
            success: 'text-green-500 dark:text-green-300',
            error: 'text-red-500 dark:text-red-300',
            warning: 'text-yellow-500 dark:text-yellow-300',
            info: 'text-blue-500 dark:text-blue-300'
          }
        },
        tooltip: {
          content:
            'fixed px-3 py-2 text-sm font-medium {base} whitespace-nowrap bg-white text-gray-900 dark:bg-slate-800 dark:text-white',
          body: 'pointer-events-auto',
          // Arrow is an 8px square rotated 45deg, half of it poking out of the
          // tooltip edge. bg-inherit picks up the tooltip background so it reads
          // as a pointer instead of a white patch.
          arrow: 'absolute w-2 h-2 rotate-45 bg-inherit border-gray-200 dark:border-gray-700',
          // Only the two sides facing away from the tooltip carry a border, so
          // the outline stays continuous around the tip. Keys are the resolved
          // placement; values assume a clockwise 45deg rotation.
          arrowSides: {
            top: 'border-b border-e', // tooltip above trigger -> tip points down
            bottom: 'border-t border-s', // tip points up
            left: 'border-t border-e', // tip points right
            right: 'border-b border-s' // tip points left
          }
        },
        tab: {
          active: 'border-b-2 border-blue-500',
          inactive: 'text-slate-500 hover:text-slate-700',
          loading: 'animate-pulse h-32 w-full rounded-lg bg-gray-200 dark:bg-slate-700',
          error: 'p-4 text-red-600 dark:text-red-400'
        },
        valid: {
          wrapper: 'relative w-full',
          iconBase:
            'absolute end-0 top-0 bottom-0 flex items-center justify-center w-10 pointer-events-none transition-opacity duration-200',
          inputError: '!border-red-500',
          inputValid: '!border-green-500',
          iconError: 'text-red-500 dark:text-red-400',
          iconValid: 'text-green-500 dark:text-green-400',
          stateInvalid: 'is-invalid',
          stateValid: 'is-valid',
          stateValidating: 'validating',
          inputPaddingIcon: 'pe-10',
          helperText: 'text-red-600 dark:text-red-400 text-xs mt-1'
        }
      }
    }

    this.options = mergeDeep(defaultOptions, options)
  }

  /**
   * ✅ Unified configuration retrieval method
   * Supports 4-level merge: Plugin Defaults -> Global User Config -> Global Plugin Config -> Direct Global Config -> Instance Config
   * Note: We use mergeDeep to ensure deep merging of options.
   *
   * Level 1: Plugin Defaults (this.pluginDefaults[componentName])
   * Level 2: Global User Config (this.options.plugins[componentName])
   * Level 3: Direct Global Config (this.options[componentName]) - Legacy/Shorthand
   * Level 4: Instance Config (instanceOpts)
   *
   * @param {string} componentName - Name of the component
   * @param {Object} [instanceOpts={}] - Instance-specific options
   * @returns {Object} The merged configuration object
   */
  getConfig(componentName, instanceOpts = {}) {
    const globalOpts = this.options || {}

    // Level 1: Plugin Defaults
    let config = this.pluginDefaults[componentName] ? { ...this.pluginDefaults[componentName] } : {}

    // Level 2: Global User Config (plugins)
    if (globalOpts.plugins && globalOpts.plugins[componentName]) {
      config = mergeDeep(config, globalOpts.plugins[componentName])
    }

    // Level 3: Direct Global Config
    if (globalOpts[componentName]) {
      config = mergeDeep(config, globalOpts[componentName])
    }

    // Level 4: Instance Config
    if (instanceOpts) {
      config = mergeDeep(config, instanceOpts)
    }

    return config
  }

  /**
   * ✅ Register plugin defaults
   *
   * @param {string} name - Component name
   * @param {Object} defaults - Default configuration object
   */
  registerPluginDefaults(name, defaults) {
    this.pluginDefaults[name] = defaults
  }

  _getUiValue(comp, elem) {
    const root = this.options.ui?.[comp]
    if (!root) return undefined
    if (typeof elem !== 'string' || elem.indexOf('.') === -1) return root?.[elem]

    const parts = elem.split('.').filter(Boolean)
    let cur = root
    for (const part of parts) {
      if (cur === null || cur === undefined) return undefined
      cur = cur[part]
    }
    return cur
  }

  _resolveUiTokens(value) {
    if (typeof value !== 'string') return value
    const base = this.options.ui?.base
    if (typeof base === 'string' && value.indexOf('{base}') !== -1) {
      return value.replaceAll('{base}', base)
    }
    return value
  }

  /**
   * Get style class from configuration or fallback
   * Support "+" prefix to append class to default
   * @param {string} comp - Component name
   * @param {string} elem - Element name
   * @param {string} defaultCls - Default class string
   * @returns {string} Final class string
   */
  getStyle(comp, elem, defaultCls) {
    const config = this._getUiValue(comp, elem)

    if (config === undefined) return this._resolveUiTokens(defaultCls)

    // Check for append mode ("+class")
    if (typeof config === 'string' && config.trim().indexOf('+') === 0) {
      return this._resolveUiTokens(`${defaultCls} ${config.trim().slice(1)}`.trim())
    }

    return this._resolveUiTokens(config)
  }

  /**
   * Set configuration before or after initialization
   *
   * This is the primary way to configure Uno. Can be called:
   * 1. Before Uno auto-initializes (recommended)
   * 2. After initialization (for runtime config updates)
   *
   * @param {Object} config - Configuration object
   * @returns {UnoInstance} this (for chaining)
   *
   * @example
   * // Before initialization
   * Uno.setConfig({
   *   debug: true,
   *   ui: { base: 'rounded-lg shadow-md' }
   * })
   *
   * // Chaining
   * Uno.setConfig({ debug: true }).setConfig({ ui: { base: 'shadow' } })
   */
  setConfig(config) {
    if (!config || typeof config !== 'object') {
      log.warn('setConfig called with invalid argument, expected object')
      return this
    }

    if (this.initialized) {
      // Runtime update
      log.info('Uno configuration updated after initialization')
      this.options = mergeDeep(this.options, config)
    } else {
      // Pre-init config storage
      this._preInitConfig = mergeDeep(this._preInitConfig, config)
    }

    return this
  }

  /**
   * Get current global configuration
   * @returns {Object} Current global configuration object
   */
  getGlobalConfig() {
    return this.initialized ? this.options : this._preInitConfig
  }

  /**
   * Register a plugin
   * @param {Function} plugin - Plugin function (Alpine, options) => void
   * @param {Object} options - Plugin options
   * @returns {UnoInstance}
   */
  use(plugin, options = {}) {
    if (this.initialized) {
      log.warn('Uno.use() called after initialization. Plugin might not work correctly.')
    }
    this.plugins.push({ plugin, options })
    return this
  }

  /**
   * Initialize Uno - Automatically waits for Alpine if needed
   *
   * This method intelligently handles Alpine initialization:
   * 1. If Alpine is already initialized → Initialize Uno immediately
   * 2. If Alpine is not ready → Wait for alpine:init event
   *
   * Usage:
   *   Uno.init()                    // Uses window.Alpine automatically
   *   Uno.init(config)              // Pass configuration
   *   Uno.init(Alpine, config)      // Explicit Alpine instance (legacy)
   *
   * @param {Object|Function} alpineOrOptions - Alpine instance or Configuration options
   * @param {Object} options - Configuration options (if first arg is Alpine)
   * @returns {Promise<Object>} Promise resolving to Alpine instance
   */
  async init(alpineOrOptions = {}, options = {}) {
    if (this.initialized) {
      log.warn('Uno has already been initialized.')
      return Alpine || (typeof window !== 'undefined' ? window.Alpine : null)
    }

    let alpine = Alpine
    let opts = options

    // Robust fallback: if Alpine import is undefined (e.g. UMD external issue), try window.Alpine
    if (!alpine && typeof window !== 'undefined' && window.Alpine) {
      alpine = window.Alpine
    }

    // Detect if first arg is Alpine instance (duck typing)
    if (
      alpineOrOptions &&
      (alpineOrOptions.version ||
        typeof alpineOrOptions.start === 'function' ||
        typeof alpineOrOptions.store === 'function')
    ) {
      alpine = alpineOrOptions
    } else {
      opts = alpineOrOptions || options
    }

    // Merge configurations: default -> preInitConfig -> init options
    this.options = mergeDeep(this.options, this._preInitConfig, opts)

    // Configure Logging
    log.setDebug(this.options.debug !== false)
    if (this.options.onError) {
      log.setReporter(this.options.onError)
    }

    // Check if Alpine is ready
    const isAlpineReady = () => {
      return alpine && typeof alpine.store === 'function'
    }

    // If Alpine is not ready, wait for alpine:init event
    if (!isAlpineReady()) {
      if (typeof document === 'undefined') {
        log.error('Alpine not found and document is unavailable. Cannot initialize Uno.')
        return null
      }

      log.debug('Alpine not ready, waiting for alpine:init event...')

      return new Promise((resolve) => {
        document.addEventListener(
          'alpine:init',
          () => {
            // Get Alpine from window after init event
            alpine = window.Alpine || Alpine

            if (!alpine) {
              log.error('Alpine still not found after alpine:init event')
              resolve(null)
              return
            }

            log.debug('Alpine ready, continuing Uno initialization')
            this._doInit(alpine)
            resolve(alpine)
          },
          { once: true }
        )
      })
    }

    // Alpine is ready, initialize immediately
    this._doInit(alpine)
    return alpine
  }

  /**
   * Internal initialization logic
   * @private
   * @param {Object} alpine - Alpine instance
   */
  _doInit(alpine) {
    log.info(`Uno v${this.version} initializing...`)

    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      if (window.htmx && typeof alpine?.initTree === 'function') {
        if (once(document, 'uno:htmx-afterSwap:initTree')) {
          document.addEventListener('htmx:afterSwap', (event) => {
            const elt = event?.detail?.elt
            if (elt) alpine.initTree(elt)
          })
        }
      }
    }

    // Register plugins
    this.plugins.forEach(({ plugin, options: pluginOptions }) => {
      try {
        // Merge global options with plugin-specific options from .use()
        const mergedOptions = mergeDeep(this.options, pluginOptions)
        plugin(alpine, mergedOptions)
      } catch (e) {
        log.error('Failed to load plugin', e)
      }
    })

    // Setup global error boundaries
    this._setupGlobalErrorHandlers()

    this.initialized = true
    log.info('Uno initialized')
  }

  /**
   * Setup global error boundaries for unhandled errors and promise rejections.
   * This ensures that all errors are properly logged and reported through the
   * configured error handler.
   *
   * Error Handling Strategy:
   * 1. Catches unhandled Promise rejections
   * 2. Catches uncaught JavaScript errors
   * 3. Reports errors through log.error() which triggers onError callback
   * 4. Prevents duplicate error handling using WeakSet
   *
   * @private
   */
  _setupGlobalErrorHandlers() {
    if (typeof window === 'undefined') return
    if (once(window, 'uno:global-error-handlers')) {
      // Track reported errors to avoid duplicates
      const reportedErrors = typeof WeakSet === 'function' ? new WeakSet() : null

      /**
       * Handle unhandled promise rejections.
       * Common causes:
       * - Async/await without try-catch
       * - Promise chain without .catch()
       * - HTMX ajax errors
       */
      window.addEventListener('unhandledrejection', (event) => {
        const reason = event.reason

        // Avoid duplicate reporting
        if (reportedErrors && reason instanceof Error) {
          if (reportedErrors.has(reason)) return
          reportedErrors.add(reason)
        }

        log.error('Unhandled Promise Rejection:', reason)

        // Optionally prevent default browser behavior (console error)
        // event.preventDefault()
      })

      /**
       * Handle uncaught JavaScript errors.
       * This catches errors that escape try-catch blocks.
       */
      window.addEventListener('error', (event) => {
        const error = event.error

        // Avoid duplicate reporting
        if (reportedErrors && error instanceof Error) {
          if (reportedErrors.has(error)) return
          reportedErrors.add(error)
        }

        // Log with context
        log.error('Uncaught Error:', {
          message: event.message,
          filename: event.filename,
          lineno: event.lineno,
          colno: event.colno,
          error: error
        })

        // Don't prevent default - let browser handle it too
      })

      log.debug('Global error handlers installed')
    }
  }
}

export const Uno = new UnoInstance()
