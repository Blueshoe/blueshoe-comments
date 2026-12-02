import type { AuthProvider, CommunityUser } from '../types/auth'
import { onBeforeUnmount, onMounted } from 'vue'
import { useState } from '#imports'
import { subscribeOAuthSignals } from '../utils/oauth-signal'
import { useCommunityApi } from './useCommunityApi'

// Stable UI order — Django SocialApp queryset order can vary by site/admin.
const PREFERRED_PROVIDERS = [
  'github',
  'google',
  'linkedin_oauth2',
  'twitter_oauth2',
  'email_link',
]

function providerRank(id: string): number {
  const index = PREFERRED_PROVIDERS.indexOf(id)
  return index === -1
    ? PREFERRED_PROVIDERS.length
    : index
}

// Client-only: concurrent callers (composable + widget mount) share one request.
let pendingAuthFetch: Promise<void> | null = null

export function useCommunityAuth() {
  const { apiBase, apiFetch } = useCommunityApi()
  const currentUser = useState<CommunityUser | null>('community-current-user', () => null)
  const providers = useState<AuthProvider[]>('community-auth-providers', () => [])
  const ready = useState('community-auth-ready', () => false)

  let unsubscribe: (() => void) | null = null
  let authPopup: Window | null = null
  let oauthLoginSettled = false

  async function loadAuth() {
    try {
      const [providersRes, sessionRes] = await Promise.all([
        apiFetch<{ providers?: AuthProvider[] } | AuthProvider[]>('/api/auth/providers/'),
        apiFetch<{ user?: CommunityUser | null } | CommunityUser | null>('/api/auth/session/'),
      ])
      const list = Array.isArray(providersRes)
        ? providersRes
        : providersRes?.providers || []
      providers.value = [...list].sort((a, b) => providerRank(a.id) - providerRank(b.id))
      const user = (sessionRes as { user?: CommunityUser | null })?.user ?? (sessionRes as CommunityUser | null)
      currentUser.value = user && typeof user === 'object' && 'id' in user
        ? user
        : null
    }
    catch {
      currentUser.value = null
    }
    finally {
      ready.value = true
    }
  }

  function fetchAuth(): Promise<void> {
    if (import.meta.server)
      return loadAuth()
    pendingAuthFetch ||= loadAuth().finally(() => {
      pendingAuthFetch = null
    })
    return pendingAuthFetch
  }

  function closeAuthPopup() {
    try {
      authPopup?.close()
    }
    catch {
      /* ignore */
    }
    authPopup = null
  }

  async function refreshAuthAfterOAuth() {
    await fetchAuth()
    closeAuthPopup()
  }

  function handleOAuthSignal() {
    if (oauthLoginSettled)
      return
    oauthLoginSettled = true
    void refreshAuthAfterOAuth()
  }

  function ensureOAuthSubscription() {
    if (import.meta.server || unsubscribe)
      return
    unsubscribe = subscribeOAuthSignals(() => handleOAuthSignal())
  }

  function loginWith(providerId: string) {
    if (import.meta.server || !apiBase.value)
      return
    ensureOAuthSubscription()
    oauthLoginSettled = false
    authPopup = window.open(
      providerRedirectUrl(providerId, `${window.location.origin}/auth-callback.html`),
      'auth-popup',
      'width=600,height=700,scrollbars=yes',
    )
    return authPopup
  }

  function loginWithRedirect(providerId: string) {
    if (import.meta.server || !apiBase.value)
      return
    window.location.href = providerRedirectUrl(providerId, window.location.href)
  }

  function providerRedirectUrl(providerId: string, callbackUrl: string): string {
    const query = new URLSearchParams({
      provider: providerId,
      callback_url: callbackUrl,
      process: 'login',
    })
    return `${apiBase.value}/_allauth/browser/v1/auth/provider/redirect?${query}`
  }

  async function requestMagicLink(email: string) {
    await apiFetch('/api/auth/magic-link/request/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        next_url: typeof window !== 'undefined'
          ? window.location.href
          : '/',
      }),
    })
  }

  async function logout() {
    await apiFetch('/api/auth/logout/', { method: 'POST' })
    currentUser.value = null
  }

  if (import.meta.client) {
    onMounted(() => {
      ensureOAuthSubscription()
      if (!ready.value)
        void fetchAuth()
    })
    onBeforeUnmount(() => {
      unsubscribe?.()
      unsubscribe = null
      closeAuthPopup()
    })
  }

  return {
    currentUser,
    providers,
    ready,
    fetchAuth,
    loginWith,
    loginWithRedirect,
    requestMagicLink,
    logout,
  }
}
