export interface CommunityThemeDark {
  accent?: string
  bg?: string
  color?: string
  radius?: string
  font?: string
  /** Optional CTA/button font; defaults to the widget body font when unset. */
  buttonFont?: string
  /** Optional CTA/button font-weight (e.g. `500` or `bold`). */
  buttonFontWeight?: string | number
  /** Optional section-heading font; falls back to buttonFont when unset. */
  headingFont?: string
  /** Optional section-heading font-weight; falls back to buttonFontWeight when unset. */
  headingFontWeight?: string | number
}

export interface CommunityThemeConfig {
  accent?: string
  bg?: string
  color?: string
  radius?: string
  font?: string
  /** Optional CTA/button font; defaults to the widget body font when unset. */
  buttonFont?: string
  /** Optional CTA/button font-weight (e.g. `500` or `bold`). */
  buttonFontWeight?: string | number
  /** Optional section-heading font; falls back to buttonFont when unset. */
  headingFont?: string
  /** Optional section-heading font-weight; falls back to buttonFontWeight when unset. */
  headingFontWeight?: string | number
  dark?: CommunityThemeDark
}

export interface CommunityAppConfig {
  theme?: CommunityThemeConfig
}
