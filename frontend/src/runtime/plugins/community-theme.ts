import type { CommunityAppConfig, CommunityThemeConfig } from '../types/theme'
import { computed } from 'vue'
import { defineNuxtPlugin, useAppConfig, useHead } from '#imports'

type ThemeValue = string | number | null | undefined

function themeVars(theme: CommunityThemeConfig): Record<string, ThemeValue> {
  const dark = theme.dark
  return {
    '--community-accent': theme.accent,
    '--community-bg': theme.bg,
    '--community-color': theme.color,
    '--community-radius': theme.radius,
    '--community-font': theme.font,
    '--community-button-font': theme.buttonFont,
    '--community-button-font-weight': theme.buttonFontWeight,
    '--community-heading-font': theme.headingFont || theme.buttonFont,
    '--community-heading-font-weight': theme.headingFontWeight ?? theme.buttonFontWeight ?? 700,
    // Dark overrides — always set *-dark so CSS can use var() without `inherit` fallback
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
  }
}

function toInlineStyle(vars: Record<string, ThemeValue>): Record<string, string> {
  const style: Record<string, string> = {}
  for (const [name, value] of Object.entries(vars)) {
    if (value !== undefined && value !== null && value !== '')
      style[name] = String(value)
  }
  return style
}

// Rendered as inline style on <html> during SSR too, so prerendered pages paint themed.
export default defineNuxtPlugin(() => {
  const appConfig = useAppConfig() as { community?: CommunityAppConfig }
  const style = computed(() => {
    const theme = appConfig.community?.theme
    return theme
      ? toInlineStyle(themeVars(theme))
      : {}
  })

  useHead({
    htmlAttrs: { style },
  })
})
