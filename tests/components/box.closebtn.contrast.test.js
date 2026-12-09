import { describe, it, expect } from 'vitest'

// box closeBtnFloating icon color non-text contrast (E7, WCAG 1.4.11, ≥3:1): light mode slate-500
// (darkens to slate-600 on hover); dark background (gray-900) pairs slate-400 / hover slate-300.
// Assertions use exact token matching to avoid 'dark:text-slate-400' substring-matching bare 'text-slate-400'.
describe('box closeBtnFloating contrast (WCAG 1.4.11)', () => {
  it('默认配置 token：亮暗两态图标色均 ≥3:1，禁止回退 slate-400 亮色', async () => {
    const { UnoInstance } = await import('../../src/core/uno')
    const uno = new UnoInstance()
    const tokens = uno.options.ui.box.closeBtnFloating.split(/\s+/)

    // Light mode: the default gray on white must be ≥3:1, darkened on hover
    expect(tokens).toContain('text-slate-500')
    expect(tokens).toContain('hover:text-slate-600')
    // Dark pairing: brightened on the dark background
    expect(tokens).toContain('dark:text-slate-400')
    expect(tokens).toContain('dark:hover:text-slate-300')
    // Forbidden fallbacks: light slate-400 (<3:1) / hover slate-500 (no darkening)
    expect(tokens).not.toContain('text-slate-400')
    expect(tokens).not.toContain('hover:text-slate-500')
  })
})
