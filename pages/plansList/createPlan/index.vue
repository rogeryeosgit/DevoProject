<template>
  <div>
    <PlanEditor ref="PlanEditorComponent" />
    <div class="d-flex flex-column flex-sm-row ga-2 mt-4">
      <v-btn color="warning" variant="elevated" :disabled="saving" @click="cancelPlan">Cancel</v-btn>
      <v-btn color="success" variant="elevated" :loading="saving" @click="submitPlan">Create Plan</v-btn>
    </div>
    <DiscardDialog v-model="discardDialog" text="This plan hasn't been created yet. If you discard it, what you've entered will be lost." @discard="discardAndLeave" />

    <v-snackbar v-model="snack" :timeout="4000" :color="snackColor">
      {{ snackText }}
      <template v-slot:actions>
        <v-btn variant="text" @click="snack = false">Close</v-btn>
      </template>
    </v-snackbar>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ middleware: ['check-auth', 'login-check', 'require-verified'] })

const planStore = usePlanStore()
const router = useRouter()

const PlanEditorComponent = ref()
const saving = ref(false)
const { snack, snackColor, snackText, showSnack } = useSnackbar()
const { discardDialog, allowLeave, discardAndLeave } = useUnsavedChangesGuard(
  () => !!PlanEditorComponent.value?.hasUnsavedChanges()
)

async function submitPlan() {
  // Set before the first await, so a double tap can't create the plan twice.
  if (saving.value) return
  saving.value = true
  const valid = await PlanEditorComponent.value.checkValidation()
  if (!valid) {
    saving.value = false
    return
  }

  const p = PlanEditorComponent.value.getPlan()
  const ok = await planStore.createPlan({
    creatorEmail: p.creatorEmail,
    planName: p.planName,
    description: p.description,
    passages: p.passages
  })
  if (ok) {
    allowLeave()
    router.push('/plansList')
  } else {
    saving.value = false
    // Stay on the page so nothing typed into the editor is lost.
    showSnack(withErrorRef("Couldn't create your plan - please try again."), 'error')
  }
}

function cancelPlan() {
  router.push('/plansList')
}
</script>
