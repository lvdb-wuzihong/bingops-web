<template>
  <div class="change-approver">
    <div class="header-card">
      <div class="header-main">
        <div>
          <div class="panel-title">应用审批人配置</div>
          <div class="panel-desc">
            为业务应用配置固定变更审批人：primary 优先，无可用 primary 时回退 backup，同角色多人则或签。
            变更审批任务创建时按「主应用配置 → 已确认影响应用配置」解析并快照到指定审批人；未配置的应用仅超管可兜底处理。
          </div>
        </div>
        <a-button @click="reloadCurrent">
          <template #icon><icon-refresh /></template>
        </a-button>
      </div>

      <div class="filter-bar">
        <a-select
          v-model="selectedAppId"
          placeholder="选择业务应用"
          allow-clear
          show-search
          :filter-option="filterAppOption"
          style="width: 300px"
          @change="onAppChange"
        >
          <a-option v-for="a in appOptions" :key="a.id" :value="a.id">{{ a.name }}（{{ a.app_code }}）</a-option>
        </a-select>
        <span v-if="!canManage" class="tip-line">当前账号无 change:manage 权限，仅可查看配置</span>
      </div>
    </div>

    <a-card :bordered="false" class="panel">
      <a-empty v-if="!selectedAppId" description="请选择业务应用查看或配置固定审批人" />
      <PageError v-else-if="loadError" description="审批人配置加载失败" :loading="loading" @retry="loadConfig" />
      <a-spin v-else :loading="loading" style="width: 100%">
        <a-form :model="form" layout="vertical">
          <a-form-item label="主审批人（primary，优先）">
            <a-select
              v-model="form.primary_user_ids"
              placeholder="选择主审批人（可多选，或签）"
              multiple
              allow-clear
              show-search
              :filter-option="filterUserOption"
              :disabled="!canManage"
            >
              <a-option v-for="u in userOptions" :key="u.id" :value="u.id" :disabled="!u.is_active">
                {{ userLabel(u) }}
              </a-option>
            </a-select>
            <template #extra>
              <span class="tip-line">该应用有可用主审批人时，审批任务只分配给 primary（不再分配 backup）</span>
            </template>
          </a-form-item>

          <a-form-item label="备审批人（backup，回退）">
            <a-select
              v-model="form.backup_user_ids"
              placeholder="选择备审批人（可多选，或签）"
              multiple
              allow-clear
              show-search
              :filter-option="filterUserOption"
              :disabled="!canManage"
            >
              <a-option v-for="u in userOptions" :key="u.id" :value="u.id" :disabled="!u.is_active">
                {{ userLabel(u) }}
              </a-option>
            </a-select>
            <template #extra>
              <span class="tip-line">仅当该应用没有可用 primary 用户（如已停用）时，回退分配 backup</span>
            </template>
          </a-form-item>

          <a-space v-if="canManage">
            <a-button type="primary" :loading="saving" @click="handleSave">保存配置</a-button>
          </a-space>
          <p class="form-hint">
            保存为覆盖式：提交后该应用审批人池整体替换；同一用户不能同时在主/备（停用用户不参与解析）；全部清空后该应用无指定审批人。
          </p>
        </a-form>
      </a-spin>
    </a-card>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { Message } from '@arco-design/web-vue'
import { IconRefresh } from '@arco-design/web-vue/es/icon'
import * as changeApi from '../../api/change'
import type { IAppApproverConfig } from '../../api/change'
import { getApps } from '../../api/app'
import type { IBusinessApp } from '../../api/app'
import { getAllUsers } from '../../api/user'
import type { IUser } from '../../types/user'
import { useUserStore } from '../../stores/user'
import PageError from '../../components/PageError.vue'

const userStore = useUserStore()
const canManage = computed(() => userStore.hasPermission('change:manage'))

const appOptions = ref<IBusinessApp[]>([])
const userOptions = ref<IUser[]>([])
const selectedAppId = ref<number | undefined>()
const config = ref<IAppApproverConfig | null>(null)

const loading = ref(false)
const loadError = ref(false)
const saving = ref(false)

const form = reactive<{ primary_user_ids: number[]; backup_user_ids: number[] }>({
  primary_user_ids: [],
  backup_user_ids: [],
})

function userLabel(u: IUser): string {
  const base = u.display_name ? `${u.display_name}（${u.username}）` : u.username
  return u.is_active ? base : `${base}（已停用）`
}

function filterAppOption(input: string, option: { value?: unknown }): boolean {
  const app = appOptions.value.find(a => a.id === option.value)
  if (!app) return false
  const kw = input.trim().toLowerCase()
  return app.name.toLowerCase().includes(kw) || app.app_code.toLowerCase().includes(kw)
}

function filterUserOption(input: string, option: { value?: unknown }): boolean {
  const user = userOptions.value.find(u => u.id === option.value)
  if (!user) return false
  const kw = input.trim().toLowerCase()
  return userLabel(user).toLowerCase().includes(kw) || user.username.toLowerCase().includes(kw)
}

async function fetchApps() {
  try {
    // 后端 page_size 上限 100，分页累加取全（上限 5 页）
    const first = await getApps({ page: 1, page_size: 100 })
    const all = [...first.data.items]
    const total = first.data.pagination.total
    for (let p = 2; all.length < total && p <= 5; p++) {
      const res = await getApps({ page: p, page_size: 100 })
      all.push(...res.data.items)
    }
    appOptions.value = all
  } catch { /* 下拉选项失败不阻断配置区 */ }
}

async function fetchUsers() {
  try {
    userOptions.value = await getAllUsers()
  } catch { /* 用户选项失败不阻断配置区 */ }
}

function applyConfig(data: IAppApproverConfig) {
  config.value = data
  form.primary_user_ids = [...(data.primary_user_ids || [])]
  form.backup_user_ids = [...(data.backup_user_ids || [])]
}

function clearConfig() {
  config.value = null
  form.primary_user_ids = []
  form.backup_user_ids = []
}

async function loadConfig() {
  if (!selectedAppId.value) {
    clearConfig()
    return
  }
  loading.value = true
  loadError.value = false
  try {
    const res = await changeApi.getChangeAppApprovers(selectedAppId.value)
    applyConfig(res.data)
  } catch {
    loadError.value = true
  } finally {
    loading.value = false
  }
}

function onAppChange() {
  clearConfig()
  loadConfig()
}

function reloadCurrent() {
  fetchApps()
  fetchUsers()
  loadConfig()
}

async function handleSave() {
  if (!selectedAppId.value) return
  const overlap = form.primary_user_ids.filter(id => form.backup_user_ids.includes(id))
  if (overlap.length) {
    Message.warning('同一用户不能同时在主审批人与备审批人中')
    return
  }
  saving.value = true
  try {
    const res = await changeApi.setChangeAppApprovers(selectedAppId.value, {
      primary_user_ids: form.primary_user_ids,
      backup_user_ids: form.backup_user_ids,
    })
    applyConfig(res.data)
    Message.success('审批人配置已保存')
  } catch { /* 拦截器已提示（用户不存在/已停用等） */ } finally {
    saving.value = false
  }
}

onMounted(() => {
  fetchApps()
  fetchUsers()
})
</script>

<style scoped lang="scss">
@use '../../assets/styles/variables' as *;

.change-approver { width: 100%; }

.header-card {
  padding: $spacing-md;
  margin-bottom: $spacing-md;
  background: $bg-card;
  border: 1px solid $border-color-light;
  border-radius: $radius-md;
}

.header-main {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: $spacing-md;
  margin-bottom: $spacing-md;
}

.panel-title { font-size: $font-size-lg; font-weight: 600; color: $text-primary; }
.panel-desc { margin-top: $spacing-xs; font-size: $font-size-xs; color: $text-hint; line-height: 1.6; }

.filter-bar { display: flex; flex-wrap: wrap; gap: $spacing-sm; align-items: center; }

.panel { background: $bg-card; border: 1px solid $border-color-light; }
.tip-line { font-size: $font-size-xs; color: $text-hint; line-height: 1.5; }
.form-hint { margin: $spacing-sm 0 0; font-size: $font-size-xs; color: $text-hint; line-height: 1.6; }
</style>
