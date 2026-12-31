<template>
  <div class="change-list">
    <div class="header-card">
      <div class="header-main">
        <div>
          <div class="panel-title">变更管理</div>
          <div class="panel-desc">
            生产变更治理与发布控制面：轻量提交（主应用/新旧版本）→ 自动解析影响对象并分级 → 错误预算门禁/审批/冻结 → 外部 CI/CD 发布执行回调；文件差异与 AI 分析异步展示供审批人参考。
          </div>
        </div>
        <a-space wrap>
          <a-button @click="fetchData">
            <template #icon><icon-refresh /></template>
          </a-button>
          <a-button v-if="canCreate" type="primary" @click="router.push({ name: 'ChangeCreate' })">
            <template #icon><icon-plus /></template>新建变更
          </a-button>
        </a-space>
      </div>

      <div class="filter-bar">
        <a-input-search
          v-model="filters.keyword"
          placeholder="搜索单号/标题"
          allow-clear
          style="width: 200px"
          @search="handleSearch"
          @clear="handleSearch"
        />
        <a-select v-model="filters.status" placeholder="状态" allow-clear style="width: 130px" @change="handleSearch">
          <a-option v-for="(m, k) in CHANGE_STATUS_MAP" :key="k" :value="k">{{ m.text }}</a-option>
        </a-select>
        <a-select v-model="filters.determined_type" placeholder="判定级别" allow-clear style="width: 110px" @change="handleSearch">
          <a-option v-for="(m, k) in CHANGE_TYPE_MAP" :key="k" :value="k">{{ m.text }}</a-option>
        </a-select>
        <a-select v-model="filters.risk_level" placeholder="风险等级" allow-clear style="width: 110px" @change="handleSearch">
          <a-option v-for="(m, k) in CHANGE_RISK_MAP" :key="k" :value="k">{{ m.text }}</a-option>
        </a-select>
        <a-select
          v-model="filters.business_app_id"
          placeholder="业务应用"
          allow-clear
          show-search
          :filter-option="filterAppOption"
          style="width: 180px"
          @change="handleSearch"
        >
          <a-option v-for="a in appOptions" :key="a.id" :value="a.id">{{ a.name }}（{{ a.app_code }}）</a-option>
        </a-select>
        <a-range-picker v-model="dateRange" value-format="YYYY-MM-DD" style="width: 240px" @change="handleSearch" />
      </div>
    </div>

    <a-card :bordered="false" class="list-card">
      <PageError v-if="loadError && !changes.length" description="变更列表加载失败" :loading="loading" @retry="fetchData" />
      <a-table
        v-else
        :data="changes"
        :loading="loading"
        :columns="columns"
        :pagination="pagination"
        row-key="id"
        @page-change="onPageChange"
        @page-size-change="onPageSizeChange"
      >
        <template #change_no="{ record }">
          <a-link class="mono-text" @click="goDetail(record.id)">{{ record.change_no }}</a-link>
        </template>
        <template #title="{ record }">
          <a-link @click="goDetail(record.id)">{{ record.title }}</a-link>
          <div v-if="record.status_reason" class="row-sub">{{ record.status_reason }}</div>
        </template>
        <template #primary_app="{ record }">
          <span v-if="record.primary_business_app_id">{{ appName(record.primary_business_app_id) }}</span>
          <span v-else>-</span>
        </template>
        <template #determined_type="{ record }">
          <a-tag size="small" :color="CHANGE_TYPE_MAP[record.determined_type]?.color || 'gray'">
            {{ CHANGE_TYPE_MAP[record.determined_type]?.text || record.determined_type }}
          </a-tag>
          <a-tag v-if="record.high_priority" size="small" color="purple" class="ml-4">高优</a-tag>
        </template>
        <template #risk_level="{ record }">
          <a-tag size="small" :color="CHANGE_RISK_MAP[record.risk_level]?.color || 'gray'">
            {{ CHANGE_RISK_MAP[record.risk_level]?.text || record.risk_level }}
          </a-tag>
        </template>
        <template #status="{ record }">
          <a-tag size="small" :color="CHANGE_STATUS_MAP[record.status]?.color || 'gray'">
            {{ CHANGE_STATUS_MAP[record.status]?.text || record.status }}
          </a-tag>
        </template>
        <template #creator="{ record }">{{ userName(record.creator_id) }}</template>
        <template #created_at="{ record }">{{ formatTime(record.created_at) }}</template>
        <template #actions="{ record }">
          <a-button type="text" size="small" @click="goDetail(record.id)">详情</a-button>
        </template>
        <template #empty>
          <a-empty description="暂无变更单，点击右上角新建" />
        </template>
      </a-table>
    </a-card>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { IconPlus, IconRefresh } from '@arco-design/web-vue/es/icon'
import * as changeApi from '../../api/change'
import {
  CHANGE_RISK_MAP,
  CHANGE_STATUS_MAP,
  CHANGE_TYPE_MAP,
} from '../../api/change'
import type { IChangeQuery, IChangeRequest } from '../../api/change'
import { getApps } from '../../api/app'
import type { IBusinessApp } from '../../api/app'
import { useUserStore } from '../../stores/user'
import { useUserNames } from '../../composables/useUserNames'
import PageError from '../../components/PageError.vue'

const router = useRouter()
const userStore = useUserStore()
const { userName, ensureUserNames } = useUserNames()

const canCreate = computed(() => userStore.hasPermission('change:create'))

const loading = ref(false)
const loadError = ref(false)
const changes = ref<IChangeRequest[]>([])
const appOptions = ref<IBusinessApp[]>([])
const dateRange = ref<[string, string] | undefined>()

const filters = reactive<{
  keyword: string
  status?: string
  determined_type?: string
  risk_level?: string
  business_app_id?: number
}>({
  keyword: '',
  status: undefined,
  determined_type: undefined,
  risk_level: undefined,
  business_app_id: undefined,
})

const pagination = reactive({ current: 1, pageSize: 20, total: 0, showTotal: true, showPageSize: true })

const columns = [
  { title: '变更单号', slotName: 'change_no', width: 160 },
  { title: '标题', slotName: 'title', ellipsis: true, tooltip: true },
  { title: '主应用', slotName: 'primary_app', width: 150, ellipsis: true, tooltip: true },
  { title: '判定级别', slotName: 'determined_type', width: 120 },
  { title: '风险', slotName: 'risk_level', width: 76 },
  { title: '状态', slotName: 'status', width: 110 },
  { title: '提交人', slotName: 'creator', width: 110 },
  { title: '创建时间', slotName: 'created_at', width: 150 },
  { title: '操作', slotName: 'actions', width: 80, fixed: 'right' as const },
]

function filterAppOption(input: string, option: { value?: unknown }): boolean {
  const app = appOptions.value.find(a => a.id === option.value)
  if (!app) return false
  const kw = input.trim().toLowerCase()
  return app.name.toLowerCase().includes(kw) || app.app_code.toLowerCase().includes(kw)
}

function formatTime(t: string | null): string {
  if (!t) return '-'
  return new Date(t).toLocaleString('zh-CN', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  })
}

function appName(id: number): string {
  const app = appOptions.value.find(a => a.id === id)
  return app ? app.name : `应用 #${id}`
}

function buildQuery(): IChangeQuery {
  const params: IChangeQuery = {
    page: pagination.current,
    page_size: pagination.pageSize,
  }
  if (filters.keyword.trim()) params.keyword = filters.keyword.trim()
  if (filters.status) params.status = filters.status
  if (filters.determined_type) params.determined_type = filters.determined_type
  if (filters.risk_level) params.risk_level = filters.risk_level
  if (filters.business_app_id) params.business_app_id = filters.business_app_id
  if (dateRange.value?.[0]) params.created_from = new Date(`${dateRange.value[0]}T00:00:00`).toISOString()
  if (dateRange.value?.[1]) params.created_to = new Date(`${dateRange.value[1]}T23:59:59`).toISOString()
  return params
}

async function fetchData() {
  loading.value = true
  loadError.value = false
  try {
    const res = await changeApi.getChanges(buildQuery())
    changes.value = res.data.items
    pagination.total = res.data.pagination.total
    await ensureUserNames(changes.value.map(c => c.creator_id))
  } catch {
    loadError.value = true
  } finally {
    loading.value = false
  }
}

async function fetchApps() {
  try {
    appOptions.value = (await getApps({ page: 1, page_size: 100 })).data.items
  } catch { /* 下拉选项失败不阻断列表 */ }
}

function handleSearch() {
  pagination.current = 1
  fetchData()
}

function onPageChange(page: number) {
  pagination.current = page
  fetchData()
}

function onPageSizeChange(size: number) {
  pagination.pageSize = size
  pagination.current = 1
  fetchData()
}

function goDetail(id: number) {
  router.push({ name: 'ChangeDetail', params: { id: String(id) } })
}

onMounted(() => {
  fetchData()
  fetchApps()
})
</script>

<style scoped lang="scss">
@use '../../assets/styles/variables' as *;

.change-list { width: 100%; }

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
.panel-desc { margin-top: $spacing-xs; font-size: $font-size-xs; color: $text-hint; }

.filter-bar {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-sm;
  align-items: center;
}

.list-card { background: $bg-card; border: 1px solid $border-color-light; }
.mono-text { font-family: $font-mono; font-size: $font-size-sm; }
.row-sub { font-size: $font-size-xs; color: $text-hint; }
.ml-4 { margin-left: 4px; }
</style>
