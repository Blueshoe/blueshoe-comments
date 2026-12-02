import type { Ref } from 'vue'
import { onBeforeUnmount, onMounted, toValue, watch } from 'vue'

/**
 * Close on pointerdown outside `root` (capture phase, like Lit widget).
 * Clicks that hit any element matching `ignoreSelector` are ignored.
 * With `enabled`, the document listener only exists while it is true.
 */
export function useClickOutside(
  root: Ref<HTMLElement | null | undefined>,
  onOutside: () => void,
  options?: {
    enabled?: Ref<boolean> | (() => boolean)
    ignoreSelector?: string
  },
) {
  const isEnabled = () => options?.enabled === undefined || toValue(options.enabled)
  let listening = false

  function onPointerDown(event: PointerEvent) {
    const el = root.value
    if (!el)
      return

    const path = event.composedPath()
    if (path.includes(el))
      return

    const ignoreSelector = options?.ignoreSelector
    if (ignoreSelector && path.some(node => node instanceof Element && node.closest(ignoreSelector)))
      return

    onOutside()
  }

  function setListening(active: boolean) {
    if (typeof document === 'undefined' || active === listening)
      return
    listening = active
    if (active)
      document.addEventListener('pointerdown', onPointerDown, true)
    else
      document.removeEventListener('pointerdown', onPointerDown, true)
  }

  if (options?.enabled !== undefined)
    watch(isEnabled, setListening)

  onMounted(() => setListening(isEnabled()))
  onBeforeUnmount(() => setListening(false))
}
