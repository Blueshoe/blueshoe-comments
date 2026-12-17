import type { CommunityAppConfig, CommunityThemeConfig } from '../types/theme'
import { computed } from 'vue'
import { defineNuxtPlugin, useAppConfig, useHead } from '#imports'

type ThemeValue = string | number | null | undefined

function declareVars(vars: Record<string, ThemeValue>): string {
  return Object.entries(vars)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([name, value]) => `${name}:${String(value)};`)
    .join('')
}

/**
 * Build a stylesheet (not inline html style attrs).
 *
 * Inline `--community-bg` on `<html>` beats `.dark { --community-bg: ... }` because
 * custom properties inherit from the same element with higher specificity — so dark
 * tokens never applied when light values were set via htmlAttrs.style.
 */
function themeStyleSheet(theme: CommunityThemeConfig): string {
  const dark = theme.dark
  const root = declareVars({
    '--community-accent': theme.accent,
    '--community-bg': theme.bg,
    '--community-color': theme.color,
    '--community-radius': theme.radius,
    '--community-font': theme.font,
    '--community-button-font': theme.buttonFont,
    '--community-button-font-weight': theme.buttonFontWeight,
    '--community-heading-font': theme.headingFont || theme.buttonFont,
    '--community-heading-font-weight': theme.headingFontWeight ?? theme.buttonFontWeight ?? 700,
    // Always set *-dark so CSS can use var() without `inherit` fallback
    // (lightningcss minify rejects `var(--x, inherit)`).
    '--community-button-font-dark': dark?.buttonFont || theme.buttonFont || 'inherit',
    '--community-button-font-weight-dark': dark?.buttonFontWeight ?? theme.buttonFontWeight ?? 600,
    '--community-heading-font-dark': dark?.headingFont
      || theme.headingFont
      || dark?.buttonFont
      || theme.buttonFont
      || 'inherit',
    '--community-heading-font-weight-dark': dark?.headingFontWeight
      ?? theme.headingFontWeight
      ?? dark?.buttonFontWeight
      ?? theme.buttonFontWeight
      ?? 700,
    ...(dark && {
      '--community-accent-dark': dark.accent || theme.accent,
      '--community-bg-dark': dark.bg || theme.bg,
      '--community-color-dark': dark.color || theme.color,
    }),
  })

  const darkActive = declareVars({
    '--community-accent': 'var(--community-accent-dark)',
    '--community-bg': 'var(--community-bg-dark)',
    '--community-color': 'var(--community-color-dark)',
    '--community-button-font': 'var(--community-button-font-dark)',
    '--community-button-font-weight': 'var(--community-button-font-weight-dark)',
    '--community-heading-font': 'var(--community-heading-font-dark)',
    '--community-heading-font-weight': 'var(--community-heading-font-weight-dark)',
  })

  return `:root{${root}}.dark,html.dark{${darkActive}}`
}

// Injected as a <style> tag during SSR too, so prerendered pages paint themed
// and `.dark` on <html> can override light tokens.
export default defineNuxtPlugin(() => {
  const appConfig = useAppConfig() as { community?: CommunityAppConfig }
  const cssText = computed(() => {
    const theme = appConfig.community?.theme
    return theme
      ? themeStyleSheet(theme)
      : ''
  })

  useHead({
    style: computed(() => {
      const text = cssText.value
      if (!text) {
        return []
      }

      return [
        {
          key: 'community-theme',
          textContent: text,
        },
      ]
    }),
  })
})
