import type { Ref } from 'vue'
import { onMounted } from 'vue'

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
const clientSyncRuns = new Map<string, Promise<void>>()

/**
 * Deduplicate in-flight syncs only.
 * Must not cache completed runs — SPA remounts clear useAsyncData while a
 * resolved sync promise would skip re-fetch and leave empty reactions.
 */
export function ensureClientSync(key: string, sync: () => Promise<void>): Promise<void> {
  if (!import.meta.client || !key)
    return Promise.resolve()

  let run = clientSyncRuns.get(key)
  if (!run) {
    run = sync().finally(() => {
      clientSyncRuns.delete(key)
    })
    clientSyncRuns.set(key, run)
  }
  return run
}

/**
 * Never reuse Nuxt payload/prerender cache for engagement on the client.
 */
export function skipClientPayloadCache(
  key: string,
  nuxtApp: { payload: { data: Record<string, unknown> } },
) {
  if (import.meta.client)
    return undefined
  return nuxtApp.payload.data[key]
}

/**
 * Ensures a visitor id exists, then syncs from network.
 * Only dedupes concurrent callers — every new mount fetches again.
 */
export function useActiveReady(
  namespace: 'comments' | 'reactions',
  threadSlug: Readonly<Ref<string>>,
  syncFromNetwork: () => Promise<void>,
  visitor: { getVisitorId: () => string, ensureVisitorId: () => string },
): () => Promise<void> {
  async function ensureActiveReady() {
    if (!import.meta.client)
      return
    const slug = threadSlug.value
    if (!slug)
      return

    visitor.ensureVisitorId()

    const key = `${namespace}:${slug}`
    let run = pendingReady.get(key)
    if (!run) {
      run = syncFromNetwork().finally(() => {
        pendingReady.delete(key)
      })
      pendingReady.set(key, run)
    }
    await run
  }

  if (import.meta.client) {
    onMounted(() => {
      void ensureActiveReady().catch(() => undefined)
    })
  }

  return ensureActiveReady
}
