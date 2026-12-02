/**
 * Provided by `nuxt-schema-org` after `installModule` in the host / playground.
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
