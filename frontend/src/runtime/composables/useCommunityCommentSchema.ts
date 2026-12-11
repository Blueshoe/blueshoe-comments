import type { ComputedRef, MaybeRefOrGetter } from 'vue'
import type { CommunityComment } from '../types/comment'
import type { BuildCommentSchemaOptions, CommentSchemaNode } from '../utils/structuredData'
import { computed, toValue } from 'vue'
import { defineArticle, defineComment, useSchemaOrg, useSchemaPageUrl } from '#community/schema-org'
import {
  countPublicComments,
  mapCommentsToSchemaNodes,
} from '../utils/structuredData'

export interface UseCommunityCommentSchemaOptions extends BuildCommentSchemaOptions {
  /**
   * Register Comment nodes with nuxt-schema-org (default: true).
   * Set false when the host registers comments itself.
   */
  inject?: boolean
}

export interface UseCommunityCommentSchemaReturn {
  /** Plain `defineComment` inputs (approved comments only) */
  nodes: ComputedRef<CommentSchemaNode[]>
  /** Total approved comments including nested replies */
  commentCount: ComputedRef<number>
}

/**
 * Emit schema.org Comment nodes via [nuxt-schema-org](https://nuxtseo.com/docs/schema-org/getting-started/introduction).
 *
 * Nested under `Article.comment` (Unhead resolves that relation; `WebPage` does
 * not). Merges with the host `defineArticle` / BlogPosting via `#article`.
 *
 * Relies on SSR / prerender: with `schemaOrg.reactive: false` (default),
 * production client `useSchemaOrg()` is a no-op, which is what we want — a
 * client re-resolve of `defineArticle({ comment })` would drop host author/image.
 */
export function useCommunityCommentSchema(
  comments: MaybeRefOrGetter<CommunityComment[]>,
  options: MaybeRefOrGetter<UseCommunityCommentSchemaOptions> = {},
): UseCommunityCommentSchemaReturn {
  const schemaPageUrl = useSchemaPageUrl()
  const resolvedOptions = computed(() => toValue(options) || {})
  const commentList = computed(() => toValue(comments) || [])

  const nodes = computed(() =>
    mapCommentsToSchemaNodes(commentList.value, {
      pageUrl: resolvedOptions.value.pageUrl || schemaPageUrl.value,
    }),
  )

  const commentCount = computed(() => countPublicComments(commentList.value))

  useSchemaOrg(() => {
    if (resolvedOptions.value.inject === false || !nodes.value.length)
      return []

    // Must be Article — webPageResolver never resolves `comment`, so nesting
    // there silently dropped every node (empty rich-results output).
    return [
      defineArticle({
        comment: nodes.value.map(node => defineComment(node)),
        commentCount: commentCount.value,
      }),
    ]
  })

  return { nodes, commentCount }
}
