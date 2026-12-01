import type { CommunityAppConfig, CommunityThemeConfig } from '../types/theme'
import { computed } from 'vue'
import { useAppConfig } from '#imports'

export function useCommunityTheme() {
  const appConfig = useAppConfig() as { community?: CommunityAppConfig }
  const theme = computed<CommunityThemeConfig>(() => appConfig.community?.theme || {})

  function cssVars(mode: 'light' | 'dark' = 'light'): Record<string, string> {
    const t = theme.value
    const dark = t.dark || {}
    const source = mode === 'dark'
      ? {
          accent: dark.accent || t.accent,
          bg: dark.bg || t.bg,
          color: dark.color || t.color,
          radius: dark.radius || t.radius,
          font: dark.font || t.font,
          buttonFont: dark.buttonFont || t.buttonFont,
          buttonFontWeight: dark.buttonFontWeight ?? t.buttonFontWeight,
          headingFont: dark.headingFont || t.headingFont || dark.buttonFont || t.buttonFont,
          headingFontWeight: dark.headingFontWeight ?? t.headingFontWeight ?? dark.buttonFontWeight ?? t.buttonFontWeight,
        }
      : {
          ...t,
          headingFont: t.headingFont || t.buttonFont,
          headingFontWeight: t.headingFontWeight ?? t.buttonFontWeight,
        }

    const vars: Record<string, string> = {}
    if (source.accent)
      vars['--community-accent'] = source.accent
    if (source.bg)
      vars['--community-bg'] = source.bg
    if (source.color)
      vars['--community-color'] = source.color
    if (source.radius)
      vars['--community-radius'] = source.radius
    if (source.font)
      vars['--community-font'] = source.font
    if (source.buttonFont)
      vars['--community-button-font'] = source.buttonFont
    if (source.buttonFontWeight !== undefined && source.buttonFontWeight !== null && source.buttonFontWeight !== '')
      vars['--community-button-font-weight'] = String(source.buttonFontWeight)
    if (source.headingFont)
      vars['--community-heading-font'] = source.headingFont
    if (source.headingFontWeight !== undefined && source.headingFontWeight !== null && source.headingFontWeight !== '')
      vars['--community-heading-font-weight'] = String(source.headingFontWeight)
    return vars
  }

  return { theme, cssVars }
}
