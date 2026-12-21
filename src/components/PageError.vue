<template>
  <div class="page-error" role="alert">
    <div class="page-error-icon"><icon-exclamation-circle /></div>
    <p class="page-error-title">{{ title }}</p>
    <p class="page-error-desc">{{ description }}</p>
    <a-button v-if="retryable" type="outline" size="small" :loading="loading" @click="emit('retry')">
      <template #icon><icon-refresh /></template>重新加载
    </a-button>
  </div>
</template>

<script setup lang="ts">
import { IconExclamationCircle, IconRefresh } from '@arco-design/web-vue/es/icon'

withDefaults(defineProps<{
  title?: string
  description?: string
  retryable?: boolean
  loading?: boolean
}>(), {
  title: '加载失败',
  description: '请检查网络或稍后重试',
  retryable: true,
  loading: false,
})

const emit = defineEmits<{ (e: 'retry'): void }>()
</script>

<style scoped lang="scss">
@use '../assets/styles/variables' as *;

.page-error {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 44px 16px;
  text-align: center;
}

.page-error-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  margin-bottom: 4px;
  font-size: 22px;
  color: $color-danger;
  background: rgba(255, 77, 79, 0.08);
  border-radius: 50%;
}

.page-error-title {
  margin: 0;
  font-size: $font-size-base;
  font-weight: 600;
  color: $text-body;
}

.page-error-desc {
  margin: 0 0 8px;
  font-size: $font-size-xs;
  color: $text-hint;
}
</style>
