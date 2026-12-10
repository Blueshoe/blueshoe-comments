import type { MaybeRefOrGetter, Ref } from 'vue'
import type { ReactionBatch, ReactionKind, ReactionTeaser } from '../types/reaction'
import type { AsyncStatus, Awaitable } from '../utils/async-data'
import { computed, toValue } from 'vue'
import { useAsyncData } from '#imports'
import { normalizeReactionCounts } from '../types/reaction'
import { ensureClientSync, skipClientPayloadCache, withAwaitable } from '../utils/async-data'
import { useCommunityApi } from './useCommunityApi'

export interface UseCommunityReactionBatchApi {
  data: Ref<ReactionBatch>
  pending: Ref<boolean>
  error: Ref<Error | null | undefined>
  refresh: (opts?: { dedupe?: 'cancel' | 'defer', cachedData?: unknown }) => Promise<void>
  status: Ref<AsyncStatus>
  batch: Ref<ReactionBatch>
}

export type UseCommunityReactionBatchReturn = Awaitable<UseCommunityReactionBatchApi>

interface RawTeaser {
  comment_count?: number
  reactions?: Partial<Record<ReactionKind, number>>
  active_reactions?: ReactionKind[]
}

function stableKey(slugs: string[]): string {
  return [...slugs].sort().join(',')
}

function toTeaser(raw: RawTeaser): ReactionTeaser {
  return {
    comment_count: raw.comment_count || 0,
    reactions: normalizeReactionCounts(raw.reactions),
  }
}

function buildBatch(
  slugs: string[],
  raw: Record<string, RawTeaser> | null | undefined,
): ReactionBatch {
  const batch: ReactionBatch = {}
  for (const slug of slugs) {
    batch[slug] = raw?.[slug]
      ? toTeaser(raw[slug])
      : { comment_count: 0, reactions: {} }
  }
  return batch
}

/**
 * Batch teaser data for ToC / blog cards.
 * Client-only live fetch — never trust generate/hydration payload for counts.
 */
export function useCommunityReactionBatch(
  slugs: MaybeRefOrGetter<string[] | string>,
): UseCommunityReactionBatchReturn {
  const { apiFetch } = useCommunityApi()

  const normalized = computed(() => {
    const value = toValue(slugs)
    const list = Array.isArray(value)
      ? value
      : value
        ? [value]
        : []
    return list.map(s => s.trim()).filter(Boolean).slice(0, 100)
  })

  const asyncKey = computed(() => `community-reactions-batch:${stableKey(normalized.value)}`)

  async function fetchBatch(slugsNow: string[]): Promise<ReactionBatch> {
    if (slugsNow.length === 0)
      return {}
    const qs = encodeURIComponent(slugsNow.join(','))
    const raw = await apiFetch<Record<string, RawTeaser>>(`/api/reactions/batch/?thread_slug=${qs}`)
    return buildBatch(slugsNow, raw)
  }

  const asyncData = useAsyncData(
    () => asyncKey.value,
    async () => fetchBatch(normalized.value),
    {
      watch: [normalized],
      default: () => ({} as ReactionBatch),
      dedupe: 'defer',
      server: false,
      immediate: false,
      getCachedData: skipClientPayloadCache,
    },
  )

  const { data, pending, error, refresh, status } = asyncData

  const ready = (async () => {
    if (!import.meta.client)
      return
    const slugsNow = [...normalized.value]
    if (slugsNow.length === 0)
      return
    try {
      await ensureClientSync(asyncKey.value, async () => {
        const fresh = await fetchBatch(slugsNow)
        data.value = fresh
        status.value = 'success'
        error.value = null
      })
    }
    catch {
      // Leave empty; onMounted/navigation can retry after key release.
    }
  })()

  return withAwaitable<UseCommunityReactionBatchApi>({
    data,
    pending,
    error,
    refresh,
    status,
    batch: data,
  }, ready)
}
