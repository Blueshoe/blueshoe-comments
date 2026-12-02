import type { Ref } from 'vue'
import { computed } from 'vue'
import { useRoute } from '#imports'
import { createSitePathResolver } from '#site-config/app/composables/utils'

export { defineArticle, defineComment, useSchemaOrg } from '#schema-org/app'

/**
 * Canonical absolute URL of the current page, resolved like nuxt-schema-org resolves
 * its own graph (`site.url` + base + trailing slash) — never the prerender origin.
 */
export function useSchemaPageUrl(): Readonly<Ref<string>> {
  const route = useRoute()
  const resolveUrl = createSitePathResolver({ canonical: true, absolute: true, withBase: true })
  return resolveUrl(computed(() => route.path))
}
