<template>
  <v-dialog v-model="open" persistent max-width="320">
    <v-card>
      <v-card-title class="text-h5">{{ title }}</v-card-title>
      <v-card-text>{{ text }}</v-card-text>
      <v-card-actions class="flex-wrap justify-end">
        <v-btn color="error" variant="text" @click="$emit('discard')">Discard</v-btn>
        <v-btn color="success" variant="text" @click="open = false">{{ keepLabel }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup lang="ts">
// Asked when leaving would throw away something the person wrote or changed.
withDefaults(defineProps<{ text: string; title?: string; keepLabel?: string }>(), {
  title: 'Discard your changes?',
  keepLabel: 'Keep editing'
})
defineEmits<{ discard: [] }>()
const open = defineModel<boolean>({ required: true })
</script>
