<script setup lang="ts">
import type { BrowserStyleChange } from '../../../../shared/types'

defineProps<{ styles: readonly BrowserStyleChange[] }>()

const place = ({ source, line }: BrowserStyleChange): string => source ? line ? `${source}:${line}` : source : ''
</script>

<template>
  <ul class="element-comment-styles">
    <li v-for="(change, index) in styles" :key="index" :title="place(change)">
      <code>{{ [...change.within ?? [], change.selector].join(' ') }}</code>
      <code>{{ change.property }}: <del v-if="change.before !== undefined">{{ change.before }}</del>{{ ' ' }}<ins
        v-if="change.after !== undefined">{{ change.after }}</ins></code>
    </li>
  </ul>
</template>
