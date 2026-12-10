import type { MaybeRefOrGetter, Ref } from 'vue'
import type { ReactionKind, ReactionSummary, ReactionToggleAction } from '../types/reaction'
import type { AsyncStatus, Awaitable } from '../utils/async-data'
import { computed, toValue } from 'vue'
import { useAsyncData } from '#imports'
import { normalizeReactionSummary, toggleReactionSummary } from '../types/reaction'
import { ensureClientSync, skipClientPayloadCache, useActiveReady, withAwaitable } from '../utils/async-data'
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
  const asyncKey = computed(() => `community-reactions:${threadSlug.value}`)

  async function fetchSummary(slugNow: string): Promise<ReactionSummary> {
    if (!slugNow)
      return emptySummary()
    const summary = await apiFetch<ReactionSummary>(
      `/api/reactions/?thread_slug=${encodeURIComponent(slugNow)}`,
    )
    return normalizeReactionSummary(summary)
  }

  const asyncData = useAsyncData(
    () => asyncKey.value,
    async () => fetchSummary(threadSlug.value),
    {
      watch: [threadSlug],
      default: emptySummary,
      dedupe: 'defer',
      server: false,
      immediate: false,
      getCachedData: skipClientPayloadCache,
    },
  )

  const { data, pending, error, refresh, status } = asyncData

  async function syncFromNetwork() {
    const slugNow = threadSlug.value
    if (!slugNow)
      return
    await ensureClientSync(asyncKey.value, async () => {
      visitor.ensureVisitorId()
      const fresh = await fetchSummary(slugNow)
      data.value = fresh
      status.value = 'success'
      error.value = null
    })
  }

  const ensureActiveReady = useActiveReady('reactions', threadSlug, syncFromNetwork, visitor)

  const ready = (async () => {
    if (!import.meta.client || !threadSlug.value)
      return
    try {
      await ensureActiveReady()
    }
    catch {
      // Empty UI until onMounted retry.
    }
  })()

  async function toggleReaction(kind: ReactionKind, commentId: number | null = null) {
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
        // Force a fresh read after toggle (bypass sync dedupe cache).
        visitor.ensureVisitorId()
        const fresh = await fetchSummary(threadSlug.value)
        data.value = fresh
        status.value = 'success'
        error.value = null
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
  }, ready)
}
