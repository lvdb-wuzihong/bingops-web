<template>
  <div class="analysis-message" v-html="html" />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { renderSafeMarkdown } from '../../../utils/markdown'

// AI 分析 message（Markdown）：先整体转义再渲染受限标签，不渲染原始 HTML
const props = defineProps<{ message: string }>()

const html = computed(() => renderSafeMarkdown(props.message || ''))
</script>

<style scoped lang="scss">
@use '../../../assets/styles/variables' as *;

.analysis-message {
  font-size: $font-size-sm;
  color: $text-body;
  line-height: 1.7;
  word-break: break-word;

  :deep(h1),
  :deep(h2),
  :deep(h3),
  :deep(h4),
  :deep(h5),
  :deep(h6) {
    margin: $spacing-sm 0 $spacing-xs;
    font-weight: 600;
    color: $text-primary;
  }

  :deep(h1) { font-size: $font-size-lg; }
  :deep(h2) { font-size: $font-size-base; }
  :deep(h3),
  :deep(h4),
  :deep(h5),
  :deep(h6) { font-size: $font-size-sm; }

  :deep(p) { margin: 0 0 $spacing-xs; }
  :deep(ul),
  :deep(ol) { margin: 0 0 $spacing-xs; padding-left: 20px; }
  :deep(li) { margin: 2px 0; }

  :deep(blockquote) {
    margin: $spacing-xs 0;
    padding: 4px $spacing-sm;
    color: $text-hint;
    background: rgba(22, 119, 255, 0.03);
    border-left: 3px solid $border-color;
  }

  :deep(code) {
    padding: 1px 4px;
    font-family: $font-mono;
    font-size: $font-size-xs;
    background: rgba(22, 119, 255, 0.06);
    border-radius: 3px;
  }

  :deep(pre) {
    margin: $spacing-xs 0;
    padding: $spacing-sm;
    overflow: auto;
    background: rgba(22, 119, 255, 0.04);
    border: 1px solid $border-color-light;
    border-radius: $radius-sm;
  }

  :deep(pre code) {
    padding: 0;
    background: transparent;
  }

  :deep(a) { color: $color-primary; }
  :deep(hr) {
    margin: $spacing-sm 0;
    border: none;
    border-top: 1px solid $border-color-light;
  }
}
</style>
