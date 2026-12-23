import type { RouteLocationNormalized } from 'vue-router'

/**
 * Asks before leaving a page with unsaved changes, whichever way the person
 * leaves within the app: Cancel, the menu, or the browser's Back button. The
 * page shows <DiscardDialog v-model="discardDialog" @discard="discardAndLeave" />.
 *
 * Call allowLeave() before navigating away after a successful save or delete.
 */
export function useUnsavedChangesGuard(hasUnsavedChanges: () => boolean, onLeave?: () => void) {
  const router = useRouter()
  const userStore = useUserStore()
  const discardDialog = ref(false)
  let leaveAllowed = false
  let destination: RouteLocationNormalized | undefined

  onBeforeRouteLeave((to) => {
    // Once logged out the page can't be saved any more, so don't hold it open.
    if (!leaveAllowed && userStore.isAuthenticated && hasUnsavedChanges()) {
      destination = to
      discardDialog.value = true
      return false
    }
    onLeave?.()
  })

  function allowLeave() {
    leaveAllowed = true
  }

  function discardAndLeave() {
    discardDialog.value = false
    allowLeave()
    if (destination) router.push(destination.fullPath)
  }

  return { discardDialog, allowLeave, discardAndLeave }
}
