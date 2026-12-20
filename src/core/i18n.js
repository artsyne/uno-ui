/**
 * Uno - Internationalization Utils
 *
 * @module uno.core.i18n
 * @version 0.1.0
 * @license MIT
 */

import en from '../locales/en'
import zhCN from '../locales/zh-CN'
import zhTW from '../locales/zh-TW'
import es from '../locales/es'
import ja from '../locales/ja'
import de from '../locales/de'
import fr from '../locales/fr'
import ko from '../locales/ko'
import pt from '../locales/pt'
import ru from '../locales/ru'
import ar from '../locales/ar'
import { log } from '../utils/log'

const initialMessages = {
  en,
  'zh-CN': zhCN,
  'zh-TW': zhTW,
  es: es,
  ja: ja,
  de: de,
  fr: fr,
  ko: ko,
  pt: pt,
  ru: ru,
  ar: ar
}

const supported = Object.keys(initialMessages)

// Locale normalization: case-insensitive, treats _/- separators alike; zh-Hant and zh-HK / zh-MO map to Traditional Chinese,
// consistent with the main site's NormalizeLocale logic.
function normalizeLocale(lang) {
  if (!lang) return ''
  const raw = String(lang).trim().replace(/_/g, '-')
  const lower = raw.toLowerCase()
  if (lower === 'zh' || lower.startsWith('zh-')) {
    if (lower.includes('hant')) return 'zh-TW'
    if (lower.includes('hans')) return 'zh-CN'
    if (/(?:^|-)(?:tw|hk|mo)(?:-|$)/.test(lower)) return 'zh-TW'
    return 'zh-CN'
  }
  // Non-Chinese tags fall back to the base language (ja-JP → ja, pt-BR → pt); unregistered codes still fall back to en.
  // The main site and Uno share the same internal codes (no region suffixes except for the special zh handling).
  const base = lower.split('-')[0]
  const matched = supported.find(
    (code) => code.toLowerCase() === lower || code.toLowerCase() === base
  )
  return matched || raw
}

function detect() {
  if (typeof localStorage !== 'undefined') {
    let saved
    try {
      saved = normalizeLocale(localStorage.getItem('uno.lang'))
    } catch {
      saved = ''
    }
    if (saved && supported.includes(saved)) return saved
  }
  if (typeof navigator !== 'undefined') {
    const candidates = [navigator.language, ...(navigator.languages || [])]
    for (const raw of candidates) {
      const lang = normalizeLocale(raw)
      if (supported.includes(lang)) return lang
    }
    return 'en'
  }
  return 'en'
}

function get(obj, path) {
  const parts = path.split('.')
  let cur = obj
  for (const p of parts) {
    if (!cur || typeof cur !== 'object' || !(p in cur)) return undefined
    cur = cur[p]
  }
  return cur
}

function deepMerge(target, source) {
  for (const key in source) {
    if (source[key] && typeof source[key] === 'object') {
      if (!target[key]) Object.assign(target, { [key]: {} })
      deepMerge(target[key], source[key])
    } else {
      Object.assign(target, { [key]: source[key] })
    }
  }
}

export function installAlpine(Alpine) {
  const existingStore = Alpine.store('i18n')
  const newStore = {
    locale: detect(),
    messages: initialMessages,
    loading: false,

    // <html lang> is emitted only by server-side templates; Uno only maintains the component message language and never writes back the document attribute.
    init() {},

    t(key, vars = {}) {
      // Access locale to ensure reactivity
      const currentLang = normalizeLocale(this.locale)
      const dict = this.messages[currentLang] || this.messages['en']
      const msg = get(dict, key)
      const str = typeof msg === 'string' ? msg : key
      return str.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? String(vars[k]) : `{${k}}`))
    },

    setLocale(lang) {
      const target = normalizeLocale(lang)
      if (!this.messages[target]) {
        log.warn(`[Uno] Language ${lang} not found. Please load it first using loadLocale().`)
        return
      }
      this.locale = target
      try {
        if (typeof localStorage !== 'undefined') localStorage.setItem('uno.lang', target)
      } catch {
        // Storage can be blocked (e.g. Safari "Block all cookies"); keep the in-memory locale only.
      }
    },

    // Alias for backward compatibility
    setLang(lang) {
      this.setLocale(lang)
    },

    extend(newMessages) {
      deepMerge(this.messages, newMessages)
    },

    async loadLocale(lang, url) {
      const target = normalizeLocale(lang)
      if (this.messages[target]) return // Already loaded

      this.loading = true
      try {
        const response = await fetch(url)
        if (!response.ok) throw new Error(`Failed to load ${lang}`)
        const data = await response.json()
        this.messages[target] = data
        this.setLocale(target)
      } catch (e) {
        log.error(`[Uno] Failed to load locale ${lang}:`, e)
      } finally {
        this.loading = false
      }
    }
  }

  if (existingStore) {
    log.info('[Uno] Merging into existing i18n store')
    // Merge messages and methods into existing store
    // We don't overwrite locale if it's already set
    if (!existingStore.messages) existingStore.messages = {}
    deepMerge(existingStore.messages, initialMessages)

    // Add methods if missing
    if (!existingStore.t) existingStore.t = newStore.t
    if (!existingStore.setLocale) existingStore.setLocale = newStore.setLocale
    if (!existingStore.setLang) existingStore.setLang = newStore.setLang
    if (!existingStore.loadLocale) existingStore.loadLocale = newStore.loadLocale

    // Ensure init is called or merged
    // Alpine stores don't support multiple init functions easily if we just attach methods
    // But if we are in the setup phase, we can wrap it?
    // Usually existingStore is the reactive proxy.
    // We just assume the user handles init if they created the store.
  } else {
    Alpine.store('i18n', newStore)
  }

  // Directive: x-t="key" or x-t.placeholder="key"
  Alpine.directive('t', (el, { expression, modifiers }, { effect }) => {
    const getI18n = () => Alpine.store('i18n')

    effect(() => {
      const store = getI18n()
      // Access locale to trigger reactivity
      // eslint-disable-next-line no-unused-vars
      const locale = store.locale
      const key = expression
      const text = store.t(key)

      if (modifiers.length > 0) {
        modifiers.forEach((attr) => {
          el.setAttribute(attr, text)
        })
      } else {
        el.textContent = text
      }
    })
  })
}
