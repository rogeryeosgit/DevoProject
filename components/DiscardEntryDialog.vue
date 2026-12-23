<template>
  <v-dialog v-model="open" persistent max-width="320">
    <v-card>
      <v-card-title class="text-h5">Discard your writing?</v-card-title>
      <v-card-text>{{ text }}</v-card-text>
      <v-card-actions class="flex-wrap justify-end">
        <v-btn color="error" variant="text" @click="$emit('discard')">Discard</v-btn>
        <v-btn color="success" variant="text" @click="open = false">Keep writing</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup lang="ts">
// Asked when Cancel would throw away something the person wrote.
defineProps<{ text: string }>()
defineEmits<{ discard: [] }>()
const open = defineModel<boolean>({ required: true })
</script>
