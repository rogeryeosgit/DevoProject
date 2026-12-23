<template>
  <div>
    <QTJournalEditor
      ref="QTJournalEditorComponent"
      :entryPassageContents="getPassageContents"
      :entryDate="date"
      :entryReference="getReference"
      draftKey="qtDraft:create"
      :draftSameDayOnly="true"
      @draft-restored="onDraftRestored"
    />
    <div class="d-flex flex-column flex-sm-row ga-2 mt-4">
      <v-btn color="warning" variant="elevated" :disabled="saving" @click="cancel">Cancel</v-btn>
      <v-btn color="primary" variant="elevated" @click="copyContents">Share</v-btn>
      <v-btn color="success" variant="elevated" :loading="saving" @click="submit">Save</v-btn>
    </div>

    <DiscardDialog
      v-model="discardDialog"
      title="Discard your writing?"
      keep-label="Keep writing"
      text="This entry hasn't been saved. If you discard it, what you've written will be lost."
      @discard="discardAndLeave"
    />
    <DiscardDialog
      v-model="leaveDialog"
      title="Leave this page?"
      keep-label="Keep writing"
      leave-label="Leave"
      text="This entry hasn't been saved. Your writing will be kept as a draft on this device until the end of today."
      @discard="leavePage"
    />

    <v-snackbar v-model="snack" :timeout="4000" :color="snackColor">
      {{ snackText }}
      <template v-slot:actions>
        <v-btn v-if="showDiscardDraftButton" variant="text" @click="discardDraftFromSnackbar">Discard</v-btn>
        <v-btn variant="text" @click="snack = false; showDiscardDraftButton = false">Close</v-btn>
      </template>
    </v-snackbar>
  </div>
</template>

<script setup lang="ts">
import { toDayIndex } from '~/stores/journal'

definePageMeta({ middleware: ['check-auth', 'login-check', 'require-verified'] })

const userStore = useUserStore()
const planStore = usePlanStore()
const passageStore = usePassageStore()
const journalStore = useJournalStore()
const router = useRouter()

const QTJournalEditorComponent = ref()

// When this page was opened. The server decides the entry's day from it
// (server/utils/entryDay.ts).
const date = ref(new Date())
const { snack, snackColor, snackText, showSnack } = useSnackbar()
const showDiscardDraftButton = ref(false)
// True from the first tap on Save until it fails, or for good once it works
// (the page is then on its way out).
const saving = ref(false)
const discardDialog = ref(false)
// Leaving any other way than Cancel (the title, the menu, Back) keeps the
// draft, so it asks a different question.
const { discardDialog: leaveDialog, allowLeave, discardAndLeave: leavePage } = useUnsavedChangesGuard(
  () => !!QTJournalEditorComponent.value?.hasUnsavedChanges(),
  () => QTJournalEditorComponent.value?.flushDraft()
)

// require-verified (middleware) owns the security gate now - two page-level
// approaches were tried here first (an onMounted probe, then a
// useAsyncData + reactive watch) and both were confirmed unreliable in
// production: navigateTo() called from anywhere in this page's own
// setup/lifecycle did not reliably take effect, letting the page render
// fully anyway. This is back to plain UX polish only - showing the correct
// plan's passage after a refresh - with no security responsibility.
onMounted(async () => {
  try {
    await planStore.getPlanChosen()
    await passageStore.refreshPassage()
  } catch (e) {
    reportClientError('new entry page: loading the chosen plan\'s passage failed', e)
  }
})

// A page left open overnight moves on to today's passage when the person comes
// back to it, unless they've already written something about the old one.
async function startNewDay() {
  if (document.visibilityState !== 'visible' || saving.value) return
  const now = new Date()
  if (toDayIndex(now) === toDayIndex(date.value) || QTJournalEditorComponent.value?.hasUnsavedChanges()) return
  if (await passageStore.refreshPassage()) date.value = now
}
onMounted(() => {
  document.addEventListener('visibilitychange', startNewDay)
  window.addEventListener('focus', startNewDay)
})
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', startNewDay)
  window.removeEventListener('focus', startNewDay)
})

const getPassageContents = computed(() => passageStore.todaysPassage)
const getReference = computed(() => passageStore.todaysReference)

function onDraftRestored() {
  showSnack('Restored your unsaved draft', 'info')
  showDiscardDraftButton.value = true
}

function discardDraftFromSnackbar() {
  QTJournalEditorComponent.value.discardDraft()
  snack.value = false
  showDiscardDraftButton.value = false
}

function copyContents() {
  const entry = QTJournalEditorComponent.value.getEntry()
  const copyText = `${entry.passageReference}\n\nTitle: ${entry.title}\n\n${entry.thoughts}\n\nApplication: ${entry.applicationImplication}`
  navigator.clipboard.writeText(copyText).then(() => {
    showDiscardDraftButton.value = false
    showSnack('Copied to Clipboard', 'success')
  })
}

async function submit() {
  // Set before the first await: a double tap used to save the entry twice.
  if (saving.value) return
  saving.value = true
  const valid = await QTJournalEditorComponent.value.checkValidation()
  if (!valid) {
    saving.value = false
    return
  }

  const entry = QTJournalEditorComponent.value.getEntry()
  const ok = await journalStore.createEntry({
    creatorEmail: userStore.userID,
    date: date.value,
    utcOffsetMinutes: -date.value.getTimezoneOffset(),
    passageReference: getReference.value,
    title: entry.title,
    thoughts: entry.thoughts,
    applicationImplication: entry.applicationImplication
  })

  if (ok) {
    allowLeave()
    QTJournalEditorComponent.value.clearDraft()
    router.push('/journalList')
  } else {
    saving.value = false
    showDiscardDraftButton.value = false
    showSnack(withErrorRef("Couldn't save your entry — your draft is safe, please try again."), 'error')
  }
}

function cancel() {
  if (QTJournalEditorComponent.value.hasUnsavedChanges()) {
    discardDialog.value = true
    return
  }
  discardAndLeave()
}

function discardAndLeave() {
  discardDialog.value = false
  allowLeave()
  QTJournalEditorComponent.value.clearDraft()
  router.push('/journalList')
}
</script>
