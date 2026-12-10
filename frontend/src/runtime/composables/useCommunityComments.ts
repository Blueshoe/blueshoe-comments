import type { MaybeRefOrGetter, Ref } from 'vue'
import type { CommunityComment, CreateCommentPayload } from '../types/comment'
import type { AsyncStatus, Awaitable } from '../utils/async-data'
import { computed, toValue } from 'vue'
import { useAsyncData } from '#imports'
import { normalizeReactionSummary } from '../types/reaction'
import { useActiveReady, withAwaitable } from '../utils/async-data'
import { useCommunityApi } from './useCommunityApi'

export interface UseCommunityCommentsApi {
  data: Ref<CommunityComment[]>
  pending: Ref<boolean>
  error: Ref<Error | null | undefined>
  refresh: (opts?: { dedupe?: 'cancel' | 'defer', cachedData?: unknown }) => Promise<void>
  status: Ref<AsyncStatus>
  comments: Ref<CommunityComment[]>
  postComment: (
    payload: Omit<CreateCommentPayload, 'thread_slug'> & { thread_slug?: string },
  ) => Promise<CommunityComment>
  updateComment: (commentId: number, bodyMarkdown: string) => Promise<CommunityComment>
  deleteComment: (commentId: number) => Promise<void>
  ensureActiveReady: () => Promise<void>
}

export type UseCommunityCommentsReturn = Awaitable<UseCommunityCommentsApi>

function normalizeComment(comment: CommunityComment): CommunityComment {
  return {
    ...comment,
    reactions: normalizeReactionSummary(comment.reactions),
    replies: (comment.replies || []).map(normalizeComment),
  }
}

const JSON_HEADERS = { 'Content-Type': 'application/json' }

export function useCommunityComments(
  slug: MaybeRefOrGetter<string>,
): UseCommunityCommentsReturn {
  const visitor = useCommunityApi()
  const { apiFetch } = visitor
  const threadSlug = computed(() => toValue(slug))

  async function fetchComments(slugNow: string): Promise<CommunityComment[]> {
    if (!slugNow)
      return []
    const list = await apiFetch<CommunityComment[]>(
      `/api/comments/?thread_slug=${encodeURIComponent(slugNow)}`,
    )
    return (list || []).map(normalizeComment)
  }

  const asyncData = useAsyncData(
    () => `community-comments:${threadSlug.value}`,
    async () => fetchComments(threadSlug.value),
    {
      watch: [threadSlug],
      default: () => [] as CommunityComment[],
      dedupe: 'defer',
    },
  )

  const { data, pending, error, refresh, status } = asyncData

  async function syncFromNetwork() {
    const slugNow = threadSlug.value
    if (!slugNow)
      return
    visitor.ensureVisitorId()
    const fresh = await fetchComments(slugNow)
    data.value = fresh
    status.value = 'success'
    error.value = null
  }

  const ensureActiveReady = useActiveReady('comments', threadSlug, syncFromNetwork, visitor)

  async function refetch() {
    await syncFromNetwork()
  }

  async function postComment(payload: Omit<CreateCommentPayload, 'thread_slug'> & { thread_slug?: string }) {
    const body: CreateCommentPayload = {
      ...payload,
      thread_slug: payload.thread_slug || threadSlug.value,
    }
    const created = await apiFetch<CommunityComment>('/api/comments/', {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify(body),
    })
    await refetch()
    return created
  }

  async function updateComment(commentId: number, bodyMarkdown: string) {
    const updated = await apiFetch<CommunityComment>(`/api/comments/${commentId}/`, {
      method: 'PATCH',
      headers: JSON_HEADERS,
      body: JSON.stringify({ body_markdown: bodyMarkdown }),
    })
    await refetch()
    return updated
  }

  async function deleteComment(commentId: number) {
    await apiFetch<void>(`/api/comments/${commentId}/`, { method: 'DELETE' })
    await refetch()
  }

  return withAwaitable<UseCommunityCommentsApi>({
    data,
    pending,
    error,
    refresh,
    status,
    comments: data,
    postComment,
    updateComment,
    deleteComment,
    ensureActiveReady,
  }, asyncData)
}
