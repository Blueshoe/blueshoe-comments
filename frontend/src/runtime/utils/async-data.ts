import type { Ref } from 'vue'
import { onMounted } from 'vue'
import { useState } from '#imports'

export type AsyncStatus = 'idle' | 'pending' | 'success' | 'error'

/** Composable result that can be awaited for SSR blocking. */
export type Awaitable<T> = T & {
  then: (
    onFulfilled: (value: T) => unknown,
    onRejected?: (reason: unknown) => unknown,
  ) => Promise<unknown>
}

/** Awaiting resolves to `api` (with methods), not to the asyncData payload. */
export function withAwaitable<T extends object>(api: T, ready: PromiseLike<unknown>): Awaitable<T> {
  return {
    ...api,
    then(onFulfilled, onRejected) {
      return Promise.resolve(ready)
        .then(() => api)
        .then(onFulfilled, onRejected)
    },
  }
}

const pendingReady = new Map<string, Promise<void>>()

/**
 * Visitor-specific `active` state is only trustworthy once the client has a visitor id.
 * If SSR already sent one (cookie), the payload is correct; otherwise refetch once per slug.
 */
type RefreshFn = (opts?: {
  dedupe?: 'cancel' | 'defer'
  cachedData?: unknown
}) => Promise<void>

export function useActiveReady(
  namespace: 'comments' | 'reactions',
  threadSlug: Readonly<Ref<string>>,
  refresh: RefreshFn,
  visitor: { getVisitorId: () => string, ensureVisitorId: () => string },
): () => Promise<void> {
  const clientReady = useState<Record<string, boolean>>(
    `community-${namespace}-client-ready`,
    () => ({}),
  )
  const ssrHadVisitor = useState<Record<string, boolean>>(
    `community-${namespace}-ssr-visitor`,
    () => ({}),
  )

  if (import.meta.server && threadSlug.value && visitor.getVisitorId())
    ssrHadVisitor.value = { ...ssrHadVisitor.value, [threadSlug.value]: true }

  function markReady(slug: string) {
    clientReady.value = { ...clientReady.value, [slug]: true }
  }

  async function ensureActiveReady() {
    if (!import.meta.client)
      return
    const slug = threadSlug.value
    if (!slug || clientReady.value[slug])
      return

    visitor.ensureVisitorId()

    if (ssrHadVisitor.value[slug]) {
      markReady(slug)
      return
    }

    const key = `${namespace}:${slug}`
    let run = pendingReady.get(key)
    if (!run) {
      // Force a network fetch: prerendered payload is often undefined/empty
      // defaults, and during hydration getCachedData would return that and
      // skip the request. `cachedData: undefined` still counts as provided.
      run = refresh({
        dedupe: 'cancel',
        cachedData: undefined,
      })
        .catch(() => undefined)
        .finally(() => {
          markReady(slug)
          pendingReady.delete(key)
        })
      pendingReady.set(key, run)
    }
    await run
  }

  if (import.meta.client) {
    // onMounted alone is not enough: Vue skips onMounted registration while
    // the SSR flag is set, and async setup of prerendered pages runs in that
    // window — so production static pages never refreshed counts/active.
    onMounted(() => {
      void ensureActiveReady()
    })
    void Promise.resolve().then(() => ensureActiveReady())
  }

  return ensureActiveReady
}
