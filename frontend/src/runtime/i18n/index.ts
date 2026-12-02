import type { CodeOfConductContent } from '../coc/code-of-conduct'
import type { I18nKey } from './en'
import { tryUseNuxtApp } from '#imports'
import { CODE_OF_CONDUCT_I18N } from '../coc/code-of-conduct'
import { de } from './de'
import { en } from './en'

export type CommunityLocale = 'en' | 'de'

const catalogs: Record<CommunityLocale, Record<I18nKey, string>> = { en, de }

/** An explicit `lang` wins; `<html lang>` is only a fallback. */
export function resolveLang(lang?: string): CommunityLocale {
  const source = lang
    || (typeof document !== 'undefined'
      ? document.documentElement.lang
      : '')
  return source.startsWith('de')
    ? 'de'
    : 'en'
}

/** `@nuxtjs/i18n` locale — identical on server and client, unlike `<html lang>`. */
function hostLocale(): string | undefined {
  const i18n = tryUseNuxtApp()?.$i18n as { locale?: { value?: string } } | undefined
  return i18n?.locale?.value
}

export type CommunityTranslateFn = (
  key: I18nKey,
  vars?: Record<string, string | number>,
) => string

export function useCommunityI18n(lang?: string) {
  const locale = resolveLang(lang || hostLocale())
  const catalog = catalogs[locale]

  const t: CommunityTranslateFn = (key, vars) => {
    let value = catalog[key] || en[key] || key
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        value = value.replace(`{${k}}`, String(v))
      }
    }
    return value
  }

  function coc(): CodeOfConductContent {
    return CODE_OF_CONDUCT_I18N[locale]
  }

  return { locale, t, coc }
}

export type { I18nKey }
