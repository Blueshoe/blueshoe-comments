<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = defineProps<{
  challengeUrl: string
}>()

const emit = defineEmits<{
  verified: [payload: string]
  reset: []
}>()

const host = ref<HTMLElement | null>(null)
let widget: HTMLElement | null = null
let unmounted = false

function onVerified(event: Event) {
  const payload = (event as CustomEvent<{ payload?: string }>).detail?.payload || ''
  if (payload)
    emit('verified', payload)
}

function onReset() {
  emit('reset')
}

function syncChallengeUrl() {
  if (!widget || !props.challengeUrl)
    return
  // Altcha 3.7+: prop/attribute is `challenge` (URL or inline JSON). `challengeurl` is gone.
  widget.setAttribute('challenge', props.challengeUrl)
  ;(widget as HTMLElement & { challenge?: string }).challenge = props.challengeUrl
}

onMounted(async () => {
  await Promise.all([
    import('altcha'),
    import('altcha/altcha.css'),
  ])
  if (unmounted || !host.value)
    return

  widget = document.createElement('altcha-widget')
  syncChallengeUrl()
  // Match Lit widget: solve in the background, no checkbox UI.
  widget.setAttribute('display', 'invisible')
  widget.setAttribute('auto', 'onload')
  widget.addEventListener('verified', onVerified)
  widget.addEventListener('reset', onReset)
  host.value.appendChild(widget)
})

watch(() => props.challengeUrl, syncChallengeUrl)

onBeforeUnmount(() => {
  unmounted = true
  widget?.removeEventListener('verified', onVerified)
  widget?.removeEventListener('reset', onReset)
  widget = null
  host.value?.replaceChildren()
})
</script>

<template>
  <div ref="host" class="community-altcha" />
</template>
