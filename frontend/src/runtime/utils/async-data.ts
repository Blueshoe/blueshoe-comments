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
const clientSyncRuns = new Map<string, Promise<void>>()

/**
 * One awaitable network sync per key (shared across cards/widgets).
 * Failed runs release the key so a later mount can retry.
 */
export function ensureClientSync(key: string, sync: () => Promise<void>): Promise<void> {
  if (!import.meta.client || !key)
    return Promise.resolve()

  let run = clientSyncRuns.get(key)
  if (!run) {
    run = sync().catch((err) => {
      clientSyncRuns.delete(key)
      throw err
    })
    clientSyncRuns.set(key, run)
  }
  return run
}

/**
 * Never reuse Nuxt payload/prerender cache for engagement on the client.
 * Empty defaults from `server: false` were treated as successful data and
 * skipped the live fetch — reactions vanished after reload.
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
 * Ensures a visitor id exists, then runs `syncFromNetwork` once per slug.
 * Marks ready only after a successful sync so failures can retry.
 */
export function useActiveReady(
  namespace: 'comments' | 'reactions',
  threadSlug: Readonly<Ref<string>>,
  syncFromNetwork: () => Promise<void>,
  visitor: { getVisitorId: () => string, ensureVisitorId: () => string },
): () => Promise<void> {
  const clientReady = useState<Record<string, boolean>>(
    `community-${namespace}-client-ready`,
    () => ({}),
  )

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

    const key = `${namespace}:${slug}`
    let run = pendingReady.get(key)
    if (!run) {
      run = syncFromNetwork()
        .then(() => {
          markReady(slug)
        })
        .finally(() => {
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
