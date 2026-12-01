import { computed } from 'vue'
import { useRuntimeConfig } from '#imports'

export function useCommunityConfig() {
  const config = useRuntimeConfig()
  const apiBase = computed(() => {
    const base = (config.public.community as { apiBase?: string } | undefined)?.apiBase || ''
    return base.replace(/\/$/, '')
  })

  return { apiBase }
}
