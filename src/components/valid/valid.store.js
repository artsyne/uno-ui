import { VALIDATORS } from '../../utils/validation'
import { Uno } from '../../core/uno'
import { log } from '../../utils/log'

// Monotonic id source for summary titles: `aria-labelledby` must point at the
// current title even though each re-render rebuilds the summary from scratch.
let summarySeq = 0

// Monotonic id source for controls that arrive without an id: a summary link
// must anchor the real control, so we mint a stable id rather than fall
// back to the inline `{field}-error` element, which is not focusable.
let fieldSeq = 0

// Scroll behavior honors prefers-reduced-motion (C1/E6): smooth scrolling is
// motion, so reduced-motion users get an instant jump. matchMedia is absent in
// some test/DOM environments, where we keep the smooth default.
const scrollBehavior = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ? 'auto'
      : 'smooth'
    : 'smooth'

// Human-readable field name for a summary link: prefer the associated
// <label> (native `labels` covers `for`, `closest` covers wrapping labels), then
// aria-label / aria-labelledby, finally the raw field name as a last resort.
const getFieldLabel = (field, fieldName) => {
  const lab = (field.labels && field.labels[0]) || (field.closest && field.closest('label'))
  if (lab && lab.textContent.trim()) return lab.textContent.trim()
  const ariaLabel = field.getAttribute && field.getAttribute('aria-label')
  if (ariaLabel && ariaLabel.trim()) return ariaLabel.trim()
  const labelledBy = field.getAttribute && field.getAttribute('aria-labelledby')
  if (labelledBy) {
    const ref = document.getElementById(labelledBy.trim().split(/\s+/)[0])
    if (ref && ref.textContent.trim()) return ref.textContent.trim()
  }
  return fieldName
}

export const createValidStore = (Alpine) => ({
  /**
   * Validation error messages keyed by field name.
   * @type {Object.<string, string>}
   */
  errors: {},

  /**
   * Validation rules keyed by field name.
   * Rules are stored as normalized arrays of rule objects.
   * @type {Object.<string, Array<Object>>}
   */
  rules: {},

  /**
   * Fields currently undergoing async validation.
   * @type {Object.<string, boolean>}
   */
  validating: {},

  /**
   * Custom validators registry.
   * @type {Object.<string, Function>}
   */
  customValidators: {},

  /**
   * Debounce timers for async validation.
   * @type {Object.<string, number>}
   */
  timers: {},

  /**
   * Adds or updates validation rules for a field.
   *
   * @param {string} fieldName - The unique identifier for the field (name or id)
   * @param {Array|Object} config - The validation configuration
   * @param {Object} [instanceOpts={}] - Instance-specific global options
   */
  addRules(fieldName, config, instanceOpts = {}) {
    const normalizedRules = this.normalizeRules(config)

    // Merge global options (like emptyQuit) into each rule if not present
    const globalConfig = Uno.getConfig('valid', instanceOpts)

    this.rules[fieldName] = normalizedRules.map((rule) => ({
      emptyQuit: globalConfig.emptyQuit !== false, // Default to true
      ...rule
    }))
  },

  /**
   * Normalizes configuration into a standard array of rule objects.
   *
   * @param {Array|Object|string} config
   * @returns {Array<Object>}
   */
  normalizeRules(config) {
    if (!config) return []

    if (typeof config === 'string') {
      return [{ type: config }]
    }

    if (typeof config === 'object' && !Array.isArray(config)) {
      return [config]
    }

    if (Array.isArray(config)) {
      return config.map((item) => {
        if (typeof item === 'string') {
          return { type: item }
        }
        return item
      })
    }

    return []
  },

  /**
   * Registers a custom validator function.
   *
   * @param {string} name - The name of the validator
   * @param {Function} validatorFn - The validator function.
   */
  registerValidator(name, validatorFn) {
    if (typeof validatorFn === 'function') {
      this.customValidators[name] = validatorFn
    } else {
      log.error(`[Valid] Invalid validator function for ${name}`)
    }
  },

  /**
   * Validates a single field against its rules.
   *
   * @param {string} fieldName - The field identifier
   * @param {string|number} value - The value to validate
   * @param {string} [eventType='input'] - The event triggering validation ('input', 'blur', 'submit')
   * @returns {Promise<boolean>|boolean} True if valid (can be async)
   */
  async validate(fieldName, value, eventType = 'input') {
    const rules = this.rules[fieldName]
    if (!rules || rules.length === 0) return true

    // Clear previous error
    delete this.errors[fieldName]
    this.syncAriaInvalid(fieldName)

    // Clear previous timer if any (for debounce)
    if (this.timers[fieldName]) {
      clearTimeout(this.timers[fieldName])
      delete this.timers[fieldName]
    }

    const strValue = value === null || value === undefined ? '' : String(value)
    const isEmpty = strValue.trim() === ''

    // Iterate through rules in order
    for (const rule of rules) {
      // 0. Trigger Check
      // 'submit' event should always run all rules.
      if (eventType === 'input') {
        if (rule.trigger === 'blur' || rule.realtime === false) {
          continue
        }
      }

      // 1. EmptyQuit Check
      // If value is empty, and this rule is NOT 'required', and emptyQuit is enabled
      // Then skip this rule.
      const isRequired = rule.type === 'required' || rule.required === true
      if (isEmpty && !isRequired && rule.emptyQuit !== false) {
        continue
      }

      // 2. Debounce Check
      // Only debounce on 'input' event. Blur and Submit should be immediate.
      if (rule.debounce > 0 && eventType === 'input') {
        // If we hit a debounced rule, we must pause execution and wait
        // This makes the whole validate function async
        this.validating[fieldName] = true

        return new Promise((resolve) => {
          this.timers[fieldName] = setTimeout(async () => {
            const result = await this.executeRule(fieldName, value, rule, strValue)
            delete this.validating[fieldName]

            if (!result) {
              // Error found in async rule
              resolve(false)
            } else {
              // Async rule passed, strictly speaking we should continue to next rules
              // But debounce usually implies it's the last or heavy check.
              // For simplicity in this loop structure, if there are more rules after debounce,
              // they will run immediately after this promise resolves.
              // However, the current structure returns a Promise here.
              // We need to support continuing the chain.

              // RE-EVALUATE: A simple return here stops the chain.
              // If we want to support multiple debounced rules or rules after debounce,
              // we need a more complex runner.
              // For now, let's assume debounce is the final step or we just return the result of this step.
              resolve(true)
            }
          }, rule.debounce)
        })
      }

      // 3. Execute Sync Rule
      this.validating[fieldName] = true
      try {
        const result = await this.executeRule(fieldName, value, rule, strValue)
        if (!result) {
          return false // Stop at first error
        }
      } finally {
        delete this.validating[fieldName]
      }
    }

    return true
  },

  /**
   * Executes a single rule.
   *
   * @param {string} fieldName
   * @param {any} value
   * @param {Object} rule
   * @param {string} strValue
   * @returns {Promise<boolean>}
   */
  async executeRule(fieldName, value, rule, strValue) {
    let isValid = true
    let errorMsg = ''
    const type = rule.type

    // --- Built-in Validators ---

    // Required
    if (type === 'required' || rule.required) {
      if (strValue.trim() === '') {
        isValid = false
        errorMsg = rule.msg || this.getI18nMsg('valid.required') || 'This field is required'
      }
    }
    // Standard Types (email, url, mobile, int, etc.) mapped from VALIDATORS
    else if (VALIDATORS[type]) {
      if (!VALIDATORS[type].test(strValue)) {
        isValid = false
        errorMsg = rule.msg || this.getI18nMsg(`valid.${type}`) || `Invalid ${type} format`
      }
    }
    // Length
    else if (type === 'length') {
      if (rule.min !== undefined && strValue.length < rule.min) {
        isValid = false
        errorMsg =
          rule.msg || this.getI18nMsg('valid.min', { n: rule.min }) || `Min length is ${rule.min}`
      } else if (rule.max !== undefined && strValue.length > rule.max) {
        isValid = false
        errorMsg =
          rule.msg || this.getI18nMsg('valid.max', { n: rule.max }) || `Max length is ${rule.max}`
      }
    }
    // Range (Numeric)
    else if (type === 'range') {
      const num = parseFloat(strValue)
      if (isNaN(num)) {
        isValid = false
        errorMsg = rule.msg || this.getI18nMsg('valid.number') || 'Must be a number'
      } else {
        if (rule.min !== undefined && num < rule.min) {
          isValid = false
          errorMsg =
            rule.msg ||
            this.getI18nMsg('valid.rangeMin', { n: rule.min }) ||
            `Min value is ${rule.min}`
        } else if (rule.max !== undefined && num > rule.max) {
          isValid = false
          errorMsg =
            rule.msg ||
            this.getI18nMsg('valid.rangeMax', { n: rule.max }) ||
            `Max value is ${rule.max}`
        }
      }
    }
    // Pattern (Regex)
    else if (type === 'pattern' || rule.pattern) {
      const pattern = rule.pattern instanceof RegExp ? rule.pattern : new RegExp(rule.pattern)
      if (!pattern.test(strValue)) {
        isValid = false
        errorMsg = rule.msg || this.getI18nMsg('valid.pattern') || 'Invalid format'
      }
    }
    // Match (Another field)
    else if (type === 'match' || rule.match) {
      const selector = rule.match || rule.selector || rule.target
      if (!selector) {
        // Configuration error, skip or warn?
        // Treating as valid to avoid blocking, but logging warning could be good.
        return true
      }

      const target =
        document.querySelector(selector.startsWith('#') ? selector : `[name="${selector}"]`) ||
        document.getElementById(selector)

      if (target && strValue !== target.value) {
        isValid = false
        errorMsg = rule.msg || this.getI18nMsg('valid.match') || 'Fields do not match'
      }
    }
    // Custom Validator
    else if (type === 'custom' || type === 'validator' || rule.fn || this.customValidators[type]) {
      let validatorFn = rule.fn || rule.name
      if (typeof validatorFn === 'string') {
        validatorFn = this.customValidators[validatorFn]
      } else if (!validatorFn && this.customValidators[type]) {
        validatorFn = this.customValidators[type]
      }

      if (typeof validatorFn === 'function') {
        try {
          const result = await validatorFn(value, fieldName, rule)
          if (result === false) {
            isValid = false
            errorMsg = rule.msg || 'Validation failed'
          } else if (typeof result === 'string') {
            isValid = false
            errorMsg = result
          } else if (typeof result === 'object' && result.valid === false) {
            isValid = false
            errorMsg = result.message || rule.msg || 'Validation failed'
          }
        } catch (e) {
          log.error(`[Valid] Error in custom validator for ${fieldName}`, e)
          isValid = false
          errorMsg = 'Validation error'
        }
      } else {
        log.warn(`[Valid] Custom validator not found: ${type || rule.fn}`)
      }
    }

    if (!isValid) {
      this.errors[fieldName] = errorMsg
      this.syncAriaInvalid(fieldName)
      // Important: Reactive update for Alpine to pick up the change immediately
      // Depending on Alpine version, this might need explicit handling, but usually assignment is enough.
    }

    return isValid
  },

  /**
   * Validates all fields in a form.
   *
   * When two or more fields fail, a focusable error summary is rendered at
   * the top of the form (E4 / WCAG 3.3.1 / 3.3.3, GOV.UK pattern) and takes
   * focus; with a single failure the first offending field receives focus as
   * before. Inline messages are always kept in place (never replaced).
   *
   * @param {HTMLFormElement} form - The form element to validate
   * @returns {Promise<boolean>} True if the form is valid
   */
  async validateForm(form) {
    const inputs = form.querySelectorAll('input, select, textarea')
    let isFormValid = true
    let firstErrorField = null
    const failedFields = []

    // Re-submit is idempotent: drop a summary from a previous submit before
    // re-evaluating, so a now-passing form never keeps a stale summary.
    this.removeErrorSummary(form)

    // We need to wait for all validations
    // Use Promise.all to run them in parallel or loop for sequential?
    // Sequential is safer for focus management.

    for (const input of inputs) {
      if (input.disabled) continue

      const fieldName = input.name || input.id
      if (this.rules[fieldName]) {
        // Use 'submit' event type to ensure all rules run (ignoring trigger: 'blur' filters)
        const isValid = await this.validate(fieldName, input.value, 'submit')
        if (!isValid) {
          isFormValid = false
          if (!firstErrorField) firstErrorField = input
          failedFields.push({ input, fieldName })
        }
      }
    }

    if (!isFormValid && firstErrorField) {
      const globalConfig = Uno.getConfig('valid') || {}
      if (failedFields.length >= 2) {
        const summary = this.renderErrorSummary(form, failedFields)
        if (summary && globalConfig.scrollOnError !== false) {
          summary.focus({ preventScroll: true })
          summary.scrollIntoView({ behavior: scrollBehavior(), block: 'center' })
        }
      } else if (globalConfig.scrollOnError !== false) {
        firstErrorField.focus({ preventScroll: true })
        firstErrorField.scrollIntoView({ behavior: scrollBehavior(), block: 'center' })
      }
    }

    return isFormValid
  },

  /**
   * Renders the top-of-form error summary for multi-field failures
   * (E4 / WCAG 3.3.1 / 3.3.3, GOV.UK pattern): a focusable `role="alert"`
   * container labelled by its title, with one link per failed field. Each link
   * carries the field name plus its error message and anchors the real control
   * (`input.id`, minting a stable id when the control has none) so clicking
   * focuses the control itself rather than the non-focusable inline error div.
   * Focus and scroll are separate steps and scrolling honors
   * prefers-reduced-motion. Visual classes (`ui-error-summary*`) are styled by
   * the app stylesheet (website tailwind.css), mirroring the `is-invalid` pattern.
   *
   * @param {HTMLFormElement} form - The form receiving the summary.
   * @param {Array<{input: HTMLElement, fieldName: string}>} failedFields
   * @returns {HTMLElement|null} The summary element, or null when unsupported.
   */
  renderErrorSummary(form, failedFields) {
    if (typeof document === 'undefined' || !form) return null

    const summary = document.createElement('div')
    summary.className = 'ui-error-summary'
    summary.dataset.validSummary = 'true'
    summary.setAttribute('role', 'alert')
    summary.setAttribute('tabindex', '-1')

    const titleId = `valid-error-summary-title-${++summarySeq}`
    summary.setAttribute('aria-labelledby', titleId)

    const title = document.createElement('p')
    title.className = 'ui-error-summary-title'
    title.id = titleId
    title.textContent =
      this.getI18nMsg('valid.summary_title') || 'Please fix the following problems'
    summary.appendChild(title)

    const list = document.createElement('ul')
    list.className = 'ui-error-summary-list'
    failedFields.forEach(({ input: field, fieldName }) => {
      // Anchor the real control: mint an id when missing so the link never
      // targets the inline `{field}-error` div, which cannot receive focus.
      if (!field.id) field.id = `valid-field-${++fieldSeq}`
      const anchorId = field.id

      const message = this.errors[fieldName] || ''
      const label = getFieldLabel(field, fieldName)

      const link = document.createElement('a')
      link.className = 'ui-error-summary-link'
      link.setAttribute('href', `#${anchorId}`)
      link.textContent = label && label !== message ? `${label}: ${message}` : message
      link.addEventListener('click', (evt) => {
        evt.preventDefault()
        const target = document.getElementById(anchorId) || field
        if (!target) return
        target.focus({ preventScroll: true })
        target.scrollIntoView({ behavior: scrollBehavior(), block: 'center' })
      })

      const item = document.createElement('li')
      item.appendChild(link)
      list.appendChild(item)
    })
    summary.appendChild(list)

    form.prepend(summary)
    return summary
  },

  /**
   * Removes a previously rendered error summary (matched by the
   * `data-valid-summary` flag written in renderErrorSummary).
   *
   * @param {HTMLFormElement} form - The form to clean.
   */
  removeErrorSummary(form) {
    if (!form || typeof form.querySelector !== 'function') return
    const existing = form.querySelector('[data-valid-summary]')
    if (existing) existing.remove()
  },

  showError(fieldName, message) {
    this.errors[fieldName] = message
    this.syncAriaInvalid(fieldName)
  },

  hideError(fieldName) {
    delete this.errors[fieldName]
    this.syncAriaInvalid(fieldName)
  },

  clearErrors() {
    const fields = Object.keys(this.errors)
    this.errors = {}
    fields.forEach((fieldName) => this.syncAriaInvalid(fieldName))
  },

  /**
   * Drops every trace of a field when its control is removed from the DOM:
   * the error message plus any pending debounced validation, which would
   * otherwise write an error for a control that no longer exists.
   *
   * @param {string} fieldName - The field identifier.
   */
  clearField(fieldName) {
    if (this.timers[fieldName]) {
      clearTimeout(this.timers[fieldName])
      delete this.timers[fieldName]
      delete this.validating[fieldName]
    }
    if (this.errors[fieldName]) this.hideError(fieldName)
  },

  showErrors(errorsObj) {
    Object.assign(this.errors, errorsObj)
    Object.keys(errorsObj || {}).forEach((fieldName) => this.syncAriaInvalid(fieldName))
  },

  /**
   * Resolves the DOM control backing a field name.
   *
   * Field names come from `el.name || el.id`, so look the control up by name
   * first and fall back to id.
   *
   * @param {string} fieldName - The field identifier.
   * @returns {HTMLElement|null} The matching control, or null when detached.
   */
  getFieldElement(fieldName) {
    if (typeof document === 'undefined' || !fieldName) return null
    return document.querySelector(`[name="${fieldName}"]`) || document.getElementById(fieldName)
  },

  /**
   * Mirrors the field's error state onto its `aria-invalid` attribute so screen
   * readers announce the control as invalid (WCAG 3.3.1). Called from every
   * `errors` mutation site so client-side validation and 422 server errors stay
   * in sync with the exposed state.
   *
   * @param {string} fieldName - The field identifier.
   */
  syncAriaInvalid(fieldName) {
    const el = this.getFieldElement(fieldName)
    if (!el) return
    if (this.errors[fieldName]) {
      el.setAttribute('aria-invalid', 'true')
    } else {
      el.removeAttribute('aria-invalid')
    }
  },

  getI18nMsg(key, params) {
    const i18n = Alpine.store('i18n')
    if (i18n && typeof i18n.t === 'function') {
      return i18n.t(key, params)
    }
    return null
  }
})
