/**
 * Component-level axe accessibility scan helper (component gate, docs/a11y-design.md §3.5)
 *
 * Design trade-offs:
 * - Drive uno components with the real Alpine runtime (jsdom environment) and scan the real "hydrated" DOM
 *   instead of static template strings — `x-t.aria-label`, `:aria-modal`, `role=tab` (directives
 *   setAttribute at runtime) are invisible to static scans and would cause false positives like button-name.
 * - Implement the `toHaveNoViolations` matcher locally (same semantics as jest-axe/vitest-axe),
 *   without wrapper packages that only support old vitest versions, avoiding version compatibility risks.
 * - Component fragments are not full pages: document-level rules (region/landmark/bypass/html-has-lang/
 *   document-title/page-has-heading-one) belong to the host page and are disabled for component scans;
 *   color-contrast needs a real layout engine (jsdom has none) and is covered by manual sampling in the dedicated contrast review.
 */
import { expect } from 'vitest'
import axe from 'axe-core'

export const COMPONENT_AXE_RULES = {
  'color-contrast': { enabled: false },
  region: { enabled: false },
  'landmark-one-main': { enabled: false },
  'page-has-heading-one': { enabled: false },
  bypass: { enabled: false },
  'html-has-lang': { enabled: false },
  'document-title': { enabled: false }
}

expect.extend({
  toHaveNoViolations(results) {
    const violations = results?.violations ?? []
    const pass = violations.length === 0
    return {
      pass,
      message: () =>
        pass
          ? '期望存在 axe 违规，但扫描结果为零违规'
          : `${violations.length} 个 axe 违规：\n` +
            violations
              .map(
                (v) =>
                  `- ${v.id} [${v.impact}] ${v.help}\n  ` +
                  v.nodes.map((n) => n.target.join(' ')).join('\n  ')
              )
              .join('\n')
    }
  }
})

/** Wait for Alpine effects and transition timers to settle */
export const tick = (ms = 50) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Boot the real Alpine + uno (must be used in test files with the jsdom environment).
 * vitest isolates environments per file by default, so test files never pollute each other.
 *
 * @returns {Promise<{Alpine: Object, Uno: Object}>}
 */
export const bootUno = async () => {
  const Alpine = (await import('alpinejs')).default
  window.Alpine = Alpine
  const { Uno } = await import('../../src/index')
  Alpine.start()
  await tick()
  return { Alpine, Uno }
}

/**
 * Run an axe scan on the given context (component-level rule set).
 * Built-in validity guard: throws when the engine analyzed no nodes, preventing "false green from scanning an empty DOM".
 *
 * @param {Element|Document} [context] - Scan context, defaults to the whole document body
 * @returns {Promise<Object>} Raw axe results for toHaveNoViolations assertions
 */
export const scanA11y = async (context = document.body) => {
  const results = await axe.run(context, {
    resultTypes: ['violations', 'passes'],
    rules: COMPONENT_AXE_RULES
  })
  if (results.violations.length === 0 && results.passes.length === 0) {
    throw new Error('axe 引擎未分析到任何节点，请检查 jsdom 环境与扫描上下文')
  }
  return results
}
