import type { MaybeRefOrGetter, Ref } from 'vue'
import type { ReactionKind, ReactionSummary, ReactionToggleAction } from '../types/reaction'
import type { AsyncStatus, Awaitable } from '../utils/async-data'
import { computed, toValue } from 'vue'
import { useAsyncData } from '#imports'
import { normalizeReactionSummary, toggleReactionSummary } from '../types/reaction'
import { useActiveReady, withAwaitable } from '../utils/async-data'
import { useCommunityApi } from './useCommunityApi'

export interface UseCommunityReactionsApi {
  data: Ref<ReactionSummary>
  pending: Ref<boolean>
  error: Ref<Error | null | undefined>
  refresh: (opts?: { dedupe?: 'cancel' | 'defer', cachedData?: unknown }) => Promise<void>
  status: Ref<AsyncStatus>
  reactions: Ref<ReactionSummary>
  toggleReaction: (
    kind: ReactionKind,
    commentId?: number | null,
  ) => Promise<{ action?: ReactionToggleAction }>
  ensureActiveReady: () => Promise<void>
}

export type UseCommunityReactionsReturn = Awaitable<UseCommunityReactionsApi>

function emptySummary(): ReactionSummary {
  return { counts: {}, active: [] }
}

export function useCommunityReactions(
  slug: MaybeRefOrGetter<string>,
): UseCommunityReactionsReturn {
  const visitor = useCommunityApi()
  const { apiFetch } = visitor
  const threadSlug = computed(() => toValue(slug))

  const asyncData = useAsyncData(
    () => `community-reactions:${threadSlug.value}`,
    async () => {
      if (!threadSlug.value)
        return emptySummary()
      const summary = await apiFetch<ReactionSummary>(
        `/api/reactions/?thread_slug=${encodeURIComponent(threadSlug.value)}`,
      )
      return normalizeReactionSummary(summary)
    },
    {
      watch: [threadSlug],
      default: emptySummary,
      dedupe: 'defer',
    },
  )

  const { data, pending, error, refresh, status } = asyncData
  const ensureActiveReady = useActiveReady('reactions', threadSlug, refresh, visitor)

  async function toggleReaction(kind: ReactionKind, commentId: number | null = null) {
    // Wait until visitor id + active state are known — prevents wrong optimistic counts.
    await ensureActiveReady()

    const isPageReaction = commentId === null
    const snapshot = normalizeReactionSummary(data.value)
    const optimisticAction: ReactionToggleAction = snapshot.active.includes(kind)
      ? 'removed'
      : 'added'

    if (isPageReaction)
      data.value = toggleReactionSummary(snapshot, kind, optimisticAction)

    try {
      const res = await apiFetch<{ action?: ReactionToggleAction }>('/api/reactions/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          thread_slug: threadSlug.value,
          comment_id: commentId,
          kind,
        }),
      })

      if (isPageReaction && (res?.action === 'added' || res?.action === 'removed')) {
        data.value = toggleReactionSummary(snapshot, kind, res.action)
        await refresh({ dedupe: 'cancel' })
      }

      return res
    }
    catch (err) {
      if (isPageReaction)
        data.value = snapshot
      throw err
    }
  }

  return withAwaitable<UseCommunityReactionsApi>({
    data,
    pending,
    error,
    refresh,
    status,
    reactions: data,
    toggleReaction,
    ensureActiveReady,
  }, asyncData)
}
