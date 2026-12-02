import type { ComputedRef, MaybeRefOrGetter } from 'vue'
import type { CommunityComment } from '../types/comment'
import type { BuildCommentSchemaOptions, CommentSchemaNode } from '../utils/structuredData'
import { computed, toValue } from 'vue'
import { useRequestURL } from '#imports'
import { defineArticle, defineComment, useSchemaOrg } from '#schema-org/app'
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
 */
export function useCommunityCommentSchema(
  comments: MaybeRefOrGetter<CommunityComment[]>,
  options: MaybeRefOrGetter<UseCommunityCommentSchemaOptions> = {},
): UseCommunityCommentSchemaReturn {
  const requestUrl = useRequestURL()

  const resolvedOptions = computed(() => {
    const opts = toValue(options) || {}
    return {
      pageUrl: opts.pageUrl || `${requestUrl.origin}${requestUrl.pathname}`,
      inject: opts.inject !== false,
    }
  })

  const nodes = computed(() =>
    mapCommentsToSchemaNodes(toValue(comments) || [], {
      pageUrl: resolvedOptions.value.pageUrl,
    }),
  )

  const commentCount = computed(() =>
    countPublicComments(toValue(comments) || []),
  )

  useSchemaOrg(() => {
    if (!resolvedOptions.value.inject || !nodes.value.length)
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
