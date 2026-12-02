import type { Ref } from 'vue'
import type { CommunityLocale, CommunityTranslateFn } from '../i18n'
import { onMounted } from 'vue'
import { useState } from '#imports'

const DATE_LOCALES: Record<CommunityLocale, string> = {
  en: 'en-US',
  de: 'de-DE',
}

/**
 * Reference time shared via payload: hydration renders the same text as SSR/prerender,
 * then switches to the real client time after mount.
 */
export function useRelativeTimeNow(): Readonly<Ref<number>> {
  const now = useState('community-now', () => Date.now())
  onMounted(() => {
    now.value = Date.now()
  })
  return now
}

export function formatRelativeTime(
  iso: string,
  t: CommunityTranslateFn,
  locale: CommunityLocale = 'en',
  now: number = Date.now(),
): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime()))
    return ''
  const diffMs = now - date.getTime()
  const minutes = Math.floor(diffMs / 60000)
  if (minutes < 1)
    return t('relativeJustNow')
  if (minutes < 60)
    return t('relativeMinutes', { n: minutes })
  const hours = Math.floor(minutes / 60)
  if (hours < 24)
    return t('relativeHours', { n: hours })
  const days = Math.floor(hours / 24)
  if (days < 30)
    return t('relativeDays', { n: days })
  return date.toLocaleDateString(DATE_LOCALES[locale])
}
