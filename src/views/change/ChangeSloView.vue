<template>
  <div class="change-slo">
    <div class="header-card">
      <div class="header-main">
        <div>
          <div class="panel-title">SLO 与错误预算</div>
          <div class="panel-desc">
            SLO 挂载在 CMDB 业务应用上（按不可用时长口径）。错误预算决定门禁策略：剩余 ≥50% 标准模式；20%~50% 保守灰度；&lt;20% 冻结（可申请解冻特批或进入配额队列）。
          </div>
        </div>
        <a-button @click="refreshActive">
          <template #icon><icon-refresh /></template>
        </a-button>
      </div>

      <a-tabs v-model:active-key="activeTab">
        <a-tab-pane key="slo" title="SLO 配置">
          <div class="toolbar">
            <span class="toolbar-hint">同一业务应用仅允许一个启用中的 SLO 配置；列表仅返回启用中配置，删除或停用后不在列表展示。</span>
            <a-button v-if="canSloCreate" type="primary" size="small" @click="openCreate">
              <template #icon><icon-plus /></template>新建 SLO
            </a-button>
          </div>

          <PageError v-if="sloError && !slos.length" description="SLO 配置加载失败" :loading="sloLoading" @retry="fetchSlos" />
          <a-table v-else :data="slos" :loading="sloLoading" :columns="sloColumns" :pagination="false" size="small" row-key="id">
            <template #app="{ record }">
              <span>{{ record.business_app_name || `应用 #${record.business_app_id}` }}</span>
              <div class="row-sub mono-text">{{ record.app_code || `#${record.business_app_id}` }}</div>
            </template>
            <template #target="{ record }">
              <span class="target-value">{{ formatTarget(record.target) }}</span>
            </template>
            <template #window_type="{ record }">{{ WINDOW_TYPE_MAP[record.window_type] || record.window_type }}</template>
            <template #measurement="{ record }">{{ SLO_MEASUREMENT_MAP[record.measurement] || record.measurement }}</template>
            <template #enabled="{ record }">
              <a-tag size="small" :color="record.enabled ? 'green' : 'gray'">{{ record.enabled ? '启用' : '停用' }}</a-tag>
            </template>
            <template #updated_at="{ record }">{{ formatTime(record.updated_at) }}</template>
            <template #actions="{ record }">
              <a-space size="mini">
                <a-button v-if="canSloUpdate" type="text" size="small" @click="openEdit(record)">编辑</a-button>
                <a-popconfirm v-if="canSloDelete" content="删除后该应用不再受错误预算约束，确定删除？" @ok="handleDeleteSlo(record.id)">
                  <a-button type="text" size="small" status="danger">删除</a-button>
                </a-popconfirm>
              </a-space>
            </template>
            <template #empty><a-empty description="暂无 SLO 配置" /></template>
          </a-table>
        </a-tab-pane>

        <a-tab-pane key="budget" title="错误预算状态">
          <div class="toolbar">
            <span class="toolbar-hint">
              允许不可用 = 窗口分钟数 × (1 − SLO 目标)，剩余比例 = (允许不可用 − 已消耗) / 允许不可用，由平台自动计算；
              已消耗分钟数来自预算数据源（Phase 1 默认 Mock 配置，未配置时按 0 计，即剩余 100%；真实 Prometheus/VM 适配在 Phase 3 接入）
            </span>
          </div>
          <PageError v-if="budgetError && !budgets.length" description="预算状态加载失败" :loading="budgetLoading" @retry="fetchBudgets" />
          <a-table v-else :data="budgets" :loading="budgetLoading" :columns="budgetColumns" :pagination="false" size="small" row-key="business_app_id">
            <template #app="{ record }">
              <span>{{ record.business_app_name || `应用 #${record.business_app_id}` }}</span>
              <div class="row-sub mono-text">{{ record.app_code || `#${record.business_app_id}` }}</div>
            </template>
            <template #status="{ record }">
              <a-tag size="small" :color="BUDGET_STATUS_MAP[record.status]?.color || 'gray'">
                {{ BUDGET_STATUS_MAP[record.status]?.text || record.status }}
              </a-tag>
            </template>
            <template #target="{ record }">
              {{ record.has_slo && record.target ? formatTarget(record.target) : '-' }}
            </template>
            <template #window_type="{ record }">
              {{ record.window_type ? (WINDOW_TYPE_MAP[record.window_type] || record.window_type) : '-' }}
            </template>
            <template #allowed="{ record }">{{ formatMins(record.allowed_downtime_minutes) }}</template>
            <template #consumed="{ record }">{{ formatMins(record.consumed_downtime_minutes) }}</template>
            <template #remaining="{ record }">
              <template v-if="record.has_slo">
                <a-progress
                  :percent="Math.round(record.remaining_ratio * 100)"
                  :status="record.remaining_ratio < 0.2 ? 'danger' : record.remaining_ratio < 0.5 ? 'warning' : 'success'"
                  size="small"
                  :show-text="false"
                  class="budget-progress"
                />
                <span>{{ (record.remaining_ratio * 100).toFixed(1) }}%</span>
              </template>
              <span v-else>不参与约束</span>
            </template>
            <template #incident="{ record }">{{ formatTime(record.last_incident_at) }}</template>
            <template #failed="{ record }">{{ record.consecutive_failed_changes }}</template>
            <template #empty><a-empty description="暂无预算数据（请先配置 SLO）" /></template>
          </a-table>
        </a-tab-pane>
      </a-tabs>
    </div>

    <!-- SLO 新建/编辑弹窗 -->
    <a-modal
      v-model:visible="sloVisible"
      :title="editingId ? '编辑 SLO 配置' : '新建 SLO 配置'"
      :width="520"
      :ok-loading="sloSaving"
      unmount-on-close
      @ok="handleSaveSlo"
      @cancel="sloVisible = false"
    >
      <a-form :model="sloForm" layout="vertical">
        <a-form-item label="业务应用" required>
          <a-select
            v-if="!editingId"
            v-model="sloForm.business_app_id"
            placeholder="选择 CMDB 业务应用"
            allow-clear
            show-search
            :filter-option="filterAppOption"
          >
            <a-option v-for="a in appOptions" :key="a.id" :value="a.id">{{ a.name }}（{{ a.app_code }}）</a-option>
          </a-select>
          <a-input v-else :model-value="editingAppLabel" disabled />
        </a-form-item>
        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item label="SLO 目标（0~1 小数）" required>
              <a-input-number
                v-model="sloForm.target"
                :min="0.00001"
                :max="0.99999"
                :step="0.001"
                :precision="5"
                hide-button
                placeholder="如 0.999"
                style="width: 100%"
              />
              <template #extra>
                <span class="tip-line">0.999 = 99.9%；0.9995 = 99.95%</span>
              </template>
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="统计窗口">
              <a-select v-model="sloForm.window_type">
                <a-option v-for="(text, k) in WINDOW_TYPE_MAP" :key="k" :value="k">{{ text }}</a-option>
              </a-select>
            </a-form-item>
          </a-col>
        </a-row>
        <a-form-item label="测量口径">
          <a-input model-value="不可用时长（分钟）" disabled />
          <template #extra>
            <span class="tip-line">一期固定口径（后端枚举唯一值，无需填写）；已消耗不可用分钟数由预算数据源提供，不是在此手工填写的数值</span>
          </template>
        </a-form-item>
        <a-form-item label="指标源查询配置（JSON，可选）">
          <a-textarea
            v-model="sloForm.query_config_text"
            placeholder="{} 或留空；未来真实指标源（Prometheus/VM）适配使用"
            :auto-size="{ minRows: 3, maxRows: 8 }"
            class="mono-input"
          />
        </a-form-item>
        <a-form-item label="启用状态">
          <a-switch v-model="sloForm.enabled" />
          <span class="tip-line switch-tip">停用后此配置不在列表展示，可重新新建启用</span>
        </a-form-item>
      </a-form>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { Message } from '@arco-design/web-vue'
import { IconPlus, IconRefresh } from '@arco-design/web-vue/es/icon'
import * as changeApi from '../../api/change'
import {
  BUDGET_STATUS_MAP,
  SLO_MEASUREMENT_MAP,
  WINDOW_TYPE_MAP,
} from '../../api/change'
import type {
  IBudgetStatus,
  IChangeSlo,
  IChangeSloCreate,
  IChangeSloUpdate,
} from '../../api/change'
import { getApps } from '../../api/app'
import type { IBusinessApp } from '../../api/app'
import { useUserStore } from '../../stores/user'
import PageError from '../../components/PageError.vue'

const userStore = useUserStore()

const activeTab = ref('slo')

const canSloCreate = computed(() => userStore.hasPermission('change_slo:create'))
const canSloUpdate = computed(() => userStore.hasPermission('change_slo:update'))
const canSloDelete = computed(() => userStore.hasPermission('change_slo:delete'))

// ---------- 字典/格式化 ----------
function formatTime(t: string | null): string {
  if (!t) return '-'
  return new Date(t).toLocaleString('zh-CN', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  })
}

function formatTarget(v: number): string {
  return `${(v * 100).toFixed(4).replace(/0+$/, '').replace(/\.$/, '')}%`
}

function formatMins(v: number | null): string {
  if (v === null) return '-'
  return `${v.toFixed(1)} 分钟`
}

// ---------- SLO 配置 ----------
const sloLoading = ref(false)
const sloError = ref(false)
const slos = ref<IChangeSlo[]>([])

const sloColumns = [
  { title: '业务应用', slotName: 'app', width: 220 },
  { title: 'SLO 目标', slotName: 'target', width: 110 },
  { title: '统计窗口', slotName: 'window_type', width: 110 },
  { title: '测量口径', slotName: 'measurement', width: 180 },
  { title: '状态', slotName: 'enabled', width: 80 },
  { title: '更新时间', slotName: 'updated_at', width: 150 },
  { title: '操作', slotName: 'actions', width: 130 },
]

async function fetchSlos() {
  sloLoading.value = true
  sloError.value = false
  try {
    slos.value = (await changeApi.getChangeSlos()).data
  } catch {
    sloError.value = true
  } finally {
    sloLoading.value = false
  }
}

// ---------- 错误预算状态 ----------
const budgetLoading = ref(false)
const budgetError = ref(false)
const budgets = ref<IBudgetStatus[]>([])

const budgetColumns = [
  { title: '业务应用', slotName: 'app', width: 220 },
  { title: '预算状态', slotName: 'status', width: 100 },
  { title: 'SLO 目标', slotName: 'target', width: 96 },
  { title: '统计窗口', slotName: 'window_type', width: 100 },
  { title: '允许不可用', slotName: 'allowed', width: 110 },
  { title: '已消耗', slotName: 'consumed', width: 100 },
  { title: '剩余', slotName: 'remaining', width: 170 },
  { title: '最近故障', slotName: 'incident', width: 150 },
  { title: '连续失败', slotName: 'failed', width: 88 },
]

async function fetchBudgets() {
  budgetLoading.value = true
  budgetError.value = false
  try {
    budgets.value = (await changeApi.getChangeBudgets()).data
  } catch {
    budgetError.value = true
  } finally {
    budgetLoading.value = false
  }
}

function refreshActive() {
  if (activeTab.value === 'slo') fetchSlos()
  else fetchBudgets()
}

// ---------- 应用选项 ----------
const appOptions = ref<IBusinessApp[]>([])

function filterAppOption(input: string, option: { value?: unknown }): boolean {
  const app = appOptions.value.find(a => a.id === option.value)
  if (!app) return false
  const kw = input.trim().toLowerCase()
  return app.name.toLowerCase().includes(kw) || app.app_code.toLowerCase().includes(kw)
}

async function fetchApps() {
  try {
    appOptions.value = (await getApps({ page: 1, page_size: 100 })).data.items
  } catch { /* 下拉选项失败不阻断列表 */ }
}

// ---------- 新建/编辑 ----------
const sloVisible = ref(false)
const sloSaving = ref(false)
const editingId = ref<number | null>(null)
const editingAppLabel = ref('')

const sloForm = reactive<{
  business_app_id: number | undefined
  target: number | undefined
  window_type: 'calendar_month' | 'rolling_30d'
  query_config_text: string
  enabled: boolean
}>({
  business_app_id: undefined,
  target: 0.999,
  window_type: 'calendar_month',
  query_config_text: '',
  enabled: true,
})

function openCreate() {
  editingId.value = null
  editingAppLabel.value = ''
  sloForm.business_app_id = undefined
  sloForm.target = 0.999
  sloForm.window_type = 'calendar_month'
  sloForm.query_config_text = ''
  sloForm.enabled = true
  sloVisible.value = true
}

function openEdit(record: IChangeSlo) {
  editingId.value = record.id
  editingAppLabel.value = record.business_app_name
    ? `${record.business_app_name}（${record.app_code || `#${record.business_app_id}`}）`
    : `应用 #${record.business_app_id}`
  sloForm.business_app_id = record.business_app_id
  sloForm.target = record.target
  sloForm.window_type = (record.window_type === 'rolling_30d' ? 'rolling_30d' : 'calendar_month')
  sloForm.query_config_text = Object.keys(record.query_config || {}).length
    ? JSON.stringify(record.query_config, null, 2)
    : ''
  sloForm.enabled = record.enabled
  sloVisible.value = true
}

function parseQueryConfig(text: string): { ok: boolean; value: Record<string, unknown>; error: string } {
  const trimmed = text.trim()
  if (!trimmed) return { ok: true, value: {}, error: '' }
  try {
    const parsed: unknown = JSON.parse(trimmed)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, value: {}, error: '查询配置必须是 JSON 对象，如 {"expr": "..."}' }
    }
    return { ok: true, value: parsed as Record<string, unknown>, error: '' }
  } catch {
    return { ok: false, value: {}, error: '查询配置不是合法的 JSON' }
  }
}

async function handleSaveSlo() {
  if (!editingId.value && !sloForm.business_app_id) {
    Message.warning('请选择业务应用')
    return
  }
  if (sloForm.target === undefined || sloForm.target === null || sloForm.target <= 0 || sloForm.target >= 1) {
    Message.warning('SLO 目标须为 (0, 1) 之间的小数，如 0.999')
    return
  }
  const query = parseQueryConfig(sloForm.query_config_text)
  if (!query.ok) {
    Message.warning(query.error)
    return
  }
  sloSaving.value = true
  try {
    if (editingId.value) {
      const payload: IChangeSloUpdate = {
        target: sloForm.target,
        window_type: sloForm.window_type,
        query_config: query.value,
        enabled: sloForm.enabled,
      }
      await changeApi.updateChangeSlo(editingId.value, payload)
      Message.success('SLO 配置已更新')
    } else {
      const payload: IChangeSloCreate = {
        business_app_id: sloForm.business_app_id as number,
        target: sloForm.target,
        window_type: sloForm.window_type,
        query_config: query.value,
        enabled: sloForm.enabled,
      }
      await changeApi.createChangeSlo(payload)
      Message.success('SLO 配置已创建')
    }
    sloVisible.value = false
    await Promise.all([fetchSlos(), fetchBudgets()])
  } catch { /* 拦截器已提示 */ } finally {
    sloSaving.value = false
  }
}

async function handleDeleteSlo(id: number) {
  try {
    await changeApi.deleteChangeSlo(id)
    Message.success('已删除')
    await Promise.all([fetchSlos(), fetchBudgets()])
  } catch { /* 拦截器已提示 */ }
}

onMounted(() => {
  fetchApps()
  fetchSlos()
  fetchBudgets()
})
</script>

<style scoped lang="scss">
@use '../../assets/styles/variables' as *;

.change-slo { width: 100%; }

.header-card {
  padding: $spacing-md;
  background: $bg-card;
  border: 1px solid $border-color-light;
  border-radius: $radius-md;
}

.header-main {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: $spacing-md;
  margin-bottom: $spacing-sm;
}

.panel-title { font-size: $font-size-lg; font-weight: 600; color: $text-primary; }
.panel-desc { margin-top: $spacing-xs; font-size: $font-size-xs; color: $text-hint; line-height: 1.6; }

.toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-md;
  margin-bottom: $spacing-sm;
}

.toolbar-hint { font-size: $font-size-xs; color: $text-hint; }

.row-sub { font-size: $font-size-xs; color: $text-hint; }
.mono-text { font-family: $font-mono; font-size: $font-size-sm; }
.target-value { font-weight: 600; color: $text-primary; }
.tip-line { font-size: $font-size-xs; color: $text-hint; }
.switch-tip { margin-left: $spacing-sm; }
.mono-input :deep(textarea) { font-family: $font-mono; }

.budget-progress {
  display: inline-block;
  width: 80px;
  margin-right: 6px;
  vertical-align: middle;
}
</style>
