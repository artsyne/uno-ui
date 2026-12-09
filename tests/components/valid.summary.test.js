import { describe, it, expect, beforeEach, vi } from 'vitest'
import { TextEncoder, TextDecoder } from 'util'
// JSDOM is imported at module load time to avoid consuming the beforeEach 10s hook budget on cold start.
import { JSDOM } from 'jsdom'

global.TextEncoder = TextEncoder
global.TextDecoder = TextDecoder

// E4 (docs/a11y-design.md / ui-style-guide.md §10.4, WCAG 3.3.1/3.3.3):
// when a multi-field form submission fails, validateForm renders a focusable error summary at the top of the form
// (role="alert" tabindex="-1" aria-labelledby), each entry linking to its field,
// and moves focus to the summary; a single error keeps the current behavior of focusing the first invalid field; inline errors are kept (the summary does not replace them).
// The summary's visual classes .ui-error-summary (container/title/list/links) are provided by website tailwind.css.
describe('Valid error summary (E4, WCAG 3.3.1/3.3.3)', () => {
  let ValidPlugin
  let UnoInstance
  let Uno
  let Alpine
  let store
  let dom

  beforeEach(async () => {
    dom = new JSDOM('<!DOCTYPE html><body></body>')
    global.document = dom.window.document
    global.window = dom.window
    global.HTMLElement = dom.window.HTMLElement
    global.NodeList = dom.window.NodeList
    global.CustomEvent = dom.window.CustomEvent
    global.Event = dom.window.Event
    global.MutationObserver =
      dom.window.MutationObserver ||
      class {
        observe() {}
        disconnect() {}
        takeRecords() {
          return []
        }
      }

    const validModule = await import('../../src/components/valid')
    ValidPlugin = validModule.default
    const unoModule = await import('../../src/core/uno')
    UnoInstance = unoModule.UnoInstance
    // The plugin reads the module singleton (export const Uno = new UnoInstance()), not global.Uno;
    // reset plugin options before each test to prevent cross-test leakage
    Uno = unoModule.Uno
    Uno.options.valid = {}

    // Focus/scroll mocks leave traces on the element: a shared vi.fn() cannot tell which element was handled
    dom.window.HTMLElement.prototype.focus = vi.fn(function () {
      this.dataset.testFocus = '1'
    })
    dom.window.HTMLElement.prototype.scrollIntoView = vi.fn(function () {
      this.dataset.testScroll = '1'
    })

    store = {}
    Alpine = {
      store: (name, value) => {
        if (value) store[name] = value
        return store[name]
      },
      directive: vi.fn(),
      magic: vi.fn(),
      effect: vi.fn(),
      initTree: vi.fn()
    }

    global.Uno = new UnoInstance()
    ValidPlugin(Alpine)
  })

  /** user required / email format / pwd required (no id, no label — exercises the control-id fallback and field-name fallback) */
  const setupForm = () => {
    document.body.innerHTML = `
      <form id="testForm">
        <label for="user">用户名</label>
        <input name="user" id="user" />
        <label for="email">邮箱</label>
        <input name="email" id="email" />
        <input name="pwd" />
      </form>
    `
    return document.getElementById('testForm')
  }

  const addRules = () => {
    store.uno.valid.addRules('user', ['required'])
    store.uno.valid.addRules('email', ['email'])
    store.uno.valid.addRules('pwd', ['required'])
  }

  const summaryOf = (form) => form.querySelector('.ui-error-summary')
  const titleOf = (summary) => document.getElementById(summary.getAttribute('aria-labelledby'))

  it('多错失败 → 表单顶部渲染摘要：role=alert / tabindex=-1 / aria-labelledby 指向标题', async () => {
    Alpine.store('i18n', {
      t: (key) => (key === 'valid.summary_title' ? '请修正以下问题' : key)
    })
    const form = setupForm()
    document.getElementById('email').value = 'not-an-email'
    addRules()

    const ok = await store.uno.valid.validateForm(form)

    expect(ok).toBe(false)
    const summary = summaryOf(form)
    expect(summary).not.toBeNull()
    expect(form.firstElementChild).toBe(summary) // top of the form
    expect(summary.getAttribute('role')).toBe('alert')
    expect(summary.getAttribute('tabindex')).toBe('-1')
    expect(titleOf(summary).textContent).toBe('请修正以下问题')
    // Inline errors are kept (the summary does not replace them)
    expect(store.uno.valid.errors['user']).toBeTruthy()
    expect(store.uno.valid.errors['pwd']).toBeTruthy()
  })

  it('每条错误一条链接：href 锚定真实控件（无 id 时补 id），文字带字段名', async () => {
    const form = setupForm()
    document.getElementById('email').value = 'not-an-email'
    addRules()

    await store.uno.valid.validateForm(form)

    const links = summaryOf(form).querySelectorAll('a')
    expect(links).toHaveLength(3)
    expect(links[0].getAttribute('href')).toBe('#user')
    expect(links[1].getAttribute('href')).toBe('#email')
    // pwd without an id gets a stable id assigned; the link anchors the control itself, not the {field}-error error div
    const pwd = document.querySelector('[name="pwd"]')
    expect(pwd.id).toBeTruthy()
    expect(links[2].getAttribute('href')).toBe(`#${pwd.id}`)
    expect(document.getElementById(pwd.id)).toBe(pwd)
    // Link text = field name (label) + error message
    expect(links[0].textContent).toBe(`用户名: ${store.uno.valid.errors['user']}`)
    expect(links[1].textContent).toBe(`邮箱: ${store.uno.valid.errors['email']}`)
    // Falls back to the field name when there is no label
    expect(links[2].textContent).toBe(`pwd: ${store.uno.valid.errors['pwd']}`)
  })

  it('焦点移至摘要（而非首错字段）', async () => {
    const form = setupForm()
    document.getElementById('email').value = 'not-an-email'
    addRules()

    await store.uno.valid.validateForm(form)

    const summary = summaryOf(form)
    expect(summary.dataset.testFocus).toBe('1')
    expect(summary.dataset.testScroll).toBe('1')
    expect(document.getElementById('user').dataset.testFocus).toBeUndefined()
  })

  it('单字段失败 → 不渲染摘要，焦点仍到首错字段（现状保持）', async () => {
    const form = setupForm()
    store.uno.valid.addRules('user', ['required'])

    await store.uno.valid.validateForm(form)

    expect(summaryOf(form)).toBeNull()
    expect(document.getElementById('user').dataset.testFocus).toBe('1')
    expect(document.getElementById('user').dataset.testScroll).toBe('1')
  })

  it('点击摘要链接 → 聚焦对应字段并阻止原生跳转（GOV.UK 行为）', async () => {
    const form = setupForm()
    document.getElementById('email').value = 'not-an-email'
    addRules()
    await store.uno.valid.validateForm(form)

    const link = summaryOf(form).querySelectorAll('a')[0] // → #user
    const evt = new dom.window.MouseEvent('click', { bubbles: true, cancelable: true })
    link.dispatchEvent(evt)

    expect(evt.defaultPrevented).toBe(true)
    expect(document.getElementById('user').dataset.testFocus).toBe('1')
  })

  it('重提交成功 → 移除旧摘要；连续失败 → 至多一个摘要（幂等）', async () => {
    const form = setupForm()
    document.getElementById('email').value = 'not-an-email'
    addRules()

    await store.uno.valid.validateForm(form)
    await store.uno.valid.validateForm(form) // failing resubmission
    expect(form.querySelectorAll('.ui-error-summary')).toHaveLength(1)

    document.getElementById('user').value = 'tom'
    document.getElementById('email').value = 'tom@example.com'
    document.querySelector('[name="pwd"]').value = 'secret'
    const ok = await store.uno.valid.validateForm(form)
    expect(ok).toBe(true)
    expect(summaryOf(form)).toBeNull()
  })

  it('scrollOnError=false → 摘要仍渲染但不抢焦点（配置语义保持）', async () => {
    const form = setupForm()
    document.getElementById('email').value = 'not-an-email'
    addRules()
    Uno.options.valid = { scrollOnError: false }

    await store.uno.valid.validateForm(form)

    const summary = summaryOf(form)
    expect(summary).not.toBeNull()
    expect(summary.dataset.testFocus).toBeUndefined()
    expect(summary.dataset.testScroll).toBeUndefined()
  })

  it('无 i18n store → 标题回退英文兜底', async () => {
    const form = setupForm()
    document.getElementById('email').value = 'not-an-email'
    addRules()

    await store.uno.valid.validateForm(form)

    expect(titleOf(summaryOf(form)).textContent).toBe('Please fix the following problems')
  })

  it('点击无 id 字段的链接 → 聚焦真实控件（而非错误 div）', async () => {
    const form = setupForm()
    document.getElementById('email').value = 'not-an-email'
    addRules()
    await store.uno.valid.validateForm(form)

    const pwd = document.querySelector('[name="pwd"]')
    const link = summaryOf(form).querySelectorAll('a')[2] // → pwd
    const evt = new dom.window.MouseEvent('click', { bubbles: true, cancelable: true })
    link.dispatchEvent(evt)

    expect(evt.defaultPrevented).toBe(true)
    expect(pwd.dataset.testFocus).toBe('1')
    expect(pwd.dataset.testScroll).toBe('1')
  })

  it('字段名取 aria-label（无 <label> 时）', async () => {
    document.body.innerHTML = `
      <form id="testForm">
        <input name="user" id="user" aria-label="账号名称" />
        <input name="email" id="email" aria-label="电子邮箱" />
      </form>`
    const form = document.getElementById('testForm')
    document.getElementById('email').value = 'bad'
    store.uno.valid.addRules('user', ['required'])
    store.uno.valid.addRules('email', ['email'])

    await store.uno.valid.validateForm(form)

    const links = summaryOf(form).querySelectorAll('a')
    expect(links[0].textContent).toBe(`账号名称: ${store.uno.valid.errors['user']}`)
    expect(links[1].textContent).toBe(`电子邮箱: ${store.uno.valid.errors['email']}`)
  })

  it('字段名取包裹 label（无 for/id 关联时）', async () => {
    document.body.innerHTML = `
      <form id="testForm">
        <label>昵称<input name="user" /></label>
        <label>信箱<input name="email" /></label>
      </form>`
    const form = document.getElementById('testForm')
    form.querySelector('[name="email"]').value = 'bad'
    store.uno.valid.addRules('user', ['required'])
    store.uno.valid.addRules('email', ['email'])

    await store.uno.valid.validateForm(form)

    const links = summaryOf(form).querySelectorAll('a')
    expect(links[0].textContent).toBe(`昵称: ${store.uno.valid.errors['user']}`)
  })

  it('prefers-reduced-motion → 滚动用 auto 而非 smooth（C1/E6）', async () => {
    const behaviors = []
    dom.window.HTMLElement.prototype.scrollIntoView = vi.fn(function (opts) {
      this.dataset.testScroll = '1'
      behaviors.push(opts && opts.behavior)
    })
    dom.window.matchMedia = vi.fn((query) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query
    }))
    const form = setupForm()
    document.getElementById('email').value = 'not-an-email'
    addRules()

    await store.uno.valid.validateForm(form)

    expect(dom.window.matchMedia).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)')
    expect(behaviors.length).toBeGreaterThan(0)
    expect(behaviors.every((b) => b === 'auto')).toBe(true)
  })

  it('未开启 reduced-motion → 滚动保持 smooth', async () => {
    const behaviors = []
    dom.window.HTMLElement.prototype.scrollIntoView = vi.fn(function (opts) {
      this.dataset.testScroll = '1'
      behaviors.push(opts && opts.behavior)
    })
    dom.window.matchMedia = vi.fn(() => ({ matches: false }))
    const form = setupForm()
    document.getElementById('email').value = 'not-an-email'
    addRules()

    await store.uno.valid.validateForm(form)

    expect(behaviors.every((b) => b === 'smooth')).toBe(true)
  })
})
