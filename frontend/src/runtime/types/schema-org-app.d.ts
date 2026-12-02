/**
 * Fallback types for aliases provided by `nuxt-schema-org` / `nuxt-site-config`
 * (only used when the real modules are not resolvable, e.g. before `nuxi prepare`).
 *
 * Keep the constraint as `object` (matching `@unhead/schema-org`), not
 * `Record<string, unknown>` — interfaces without an index signature are not
 * assignable to the latter.
 */
declare module '#schema-org/app' {
  export function defineComment<T extends object>(input?: T): T
  export function defineArticle<T extends object>(input?: T): T
  export function useSchemaOrg(
    input:
      | object
      | object[]
      | (() => object | object[] | false | null | undefined),
  ): unknown
}

declare module 'altcha/altcha.css'

declare module '#site-config/app/composables/utils' {
  import type { MaybeRef, Ref } from 'vue'

  export function createSitePathResolver(options?: {
    canonical?: boolean
    absolute?: boolean
    withBase?: boolean
  }): (path: MaybeRef<string>) => Ref<string>
}
