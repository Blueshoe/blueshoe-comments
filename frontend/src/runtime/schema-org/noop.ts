import type { Ref } from 'vue'
import { computed } from 'vue'
import { useRequestURL } from '#imports'

// Stand-in for `nuxt-schema-org` when it is disabled or not installed.

export function defineArticle<T extends object>(input: T): T {
  return input
}

export function defineComment<T extends object>(input: T): T {
  return input
}

export function useSchemaOrg(_input: unknown): void {}

export function useSchemaPageUrl(): Readonly<Ref<string>> {
  const requestUrl = useRequestURL()
  return computed(() => `${requestUrl.origin}${requestUrl.pathname}`)
}
