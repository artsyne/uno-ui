import { log } from '../../utils/log'

export const registerTabDirectives = (Alpine) => {
  // ============================================================
  // Tab Directive (x-uno-tab)  // Usage: <button x-uno-tab="{ name: 'tab1' }">
  // B4 APG tabs: role=tab, reactive sync of aria-selected/roving tabindex,
  // aria-controls links the panel, ←→/Home/End keyboard rotation (focus follows activation), Space activates the focused tab.
  // ============================================================
  Alpine.directive('uno-tab', (el, { expression }, { evaluateLater, effect, cleanup }) => {
    if (!expression) {
      log.warn('[Uno] x-uno-tab directive requires a configuration object.')
      return
    }

    const getExpression = evaluateLater(expression)
    let lastConfig = null

    const parseConfig = (value) => {
      if (typeof value === 'object' && value !== null) return { ...value }
      if (typeof value === 'string') return { name: value }
      return null
    }

    // Initial Registration
    getExpression((value) => {
      const config = parseConfig(value)
      if (!config) {
        log.warn('[Uno] x-uno-tab directive value must be a string or object', value)
        return
      }

      // Default group if not specified
      if (!config.group) config.group = 'default'
      lastConfig = config

      // Register on init
      if (config.name) {
        Alpine.store('uno').tab.register(config.name, config.group)
        // B4: tab role and panel association; id convention tab-{name} (same convention as the store's deep-link HTMX trigger)
        el.setAttribute('role', 'tab')
        if (!el.id) el.id = 'tab-' + config.name
        el.setAttribute('aria-controls', config.panel || 'panel-' + config.name)
      }
    })

    // B4: aria-selected + roving tabindex sync reactively with the active state
    effect(() => {
      if (!lastConfig || !lastConfig.name) return
      const active = Alpine.store('uno').tab.isActive(lastConfig.name, lastConfig.group)
      el.setAttribute('aria-selected', active ? 'true' : 'false')
      el.setAttribute('tabindex', active ? '0' : '-1')
    })

    const onClick = (e) => {
      e.preventDefault()

      getExpression((value) => {
        const config = parseConfig(value)
        if (!config) return
        if (!config.group) config.group = 'default'
        lastConfig = config

        if (config.name) {
          Alpine.store('uno').tab.activate(config)
        }
      })
    }

    // B4 APG keyboard: ←→ rotate cyclically, Home/End jump to first/last; focus follows to the target tab and reuses
    // the click path to activate (content loading for htmx-swap tabs is handled by the anchor's hx-get; a bare activate would decouple them)
    const onKeyDown = (e) => {
      // APG requires Space to activate the focused tab: anchors have no native Space activation (the default action scrolls the page),
      // so preventDefault uniformly and synthesize a click; a button's native Space fires on keyup and is taken over here,
      // so no double activation; the repeat guard avoids rapid-fire on key hold
      if (e.key === ' ' || e.key === 'Spacebar') {
        e.preventDefault()
        if (!e.repeat) el.click()
        return
      }
      if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return
      if (!lastConfig || !lastConfig.name) return
      e.preventDefault()
      const store = Alpine.store('uno').tab
      // In RTL the visual meaning of left/right arrow keys is swapped: decide by the nearest direction container first, falling back to the document direction when unmarked.
      const scope = el.closest('[dir]') || document.documentElement
      const isRTL = typeof getComputedStyle === 'function' && getComputedStyle(scope).direction === 'rtl'
      const key = isRTL
        ? e.key === 'ArrowRight'
          ? 'ArrowLeft'
          : e.key === 'ArrowLeft'
            ? 'ArrowRight'
            : e.key
        : e.key
      const target = store.rotate(lastConfig.group, lastConfig.name, key)
      if (!target) return
      const targetEl = document.getElementById('tab-' + target)
      if (!targetEl) return
      targetEl.focus()
      targetEl.click()
    }

    el.addEventListener('click', onClick)
    el.addEventListener('keydown', onKeyDown)
    cleanup(() => {
      el.removeEventListener('click', onClick)
      el.removeEventListener('keydown', onKeyDown)
    })
  })
}
