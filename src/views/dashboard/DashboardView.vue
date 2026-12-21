<template>
  <div class="dashboard">
    <!-- 统计卡片（真实数据） -->
    <div class="stat-cards">
      <div v-for="item in statItems" :key="item.key" class="stat-card">
        <div class="stat-card-inner">
          <div class="stat-info">
            <span class="stat-label">{{ item.label }}</span>
            <span class="stat-value">{{ item.value }}</span>
          </div>
          <div class="stat-icon" :style="{ background: item.gradient }">
            <component :is="item.icon" />
          </div>
        </div>
        <div class="stat-footer">
          <span class="stat-trend" :class="item.trendClass">
            {{ item.trendText }}
          </span>
        </div>
      </div>
    </div>

    <!-- 最近资产变更 -->
    <a-card title="最近资产变更" class="activity-card solo">
      <a-table :data="recentChanges" :columns="changeColumns" :pagination="false" :bordered="false" size="small">
        <template #change_type="{ record }">
          <a-tag size="small" :color="changeTypeMeta(record.change_type).color">{{ changeTypeMeta(record.change_type).text }}</a-tag>
        </template>
        <template #object="{ record }">
          <a-link @click="$router.push({ name: 'ResourceDetail', params: { id: String(record.resource_id) } })">{{ record.resource_name || `#${record.resource_id}` }}</a-link>
        </template>
        <template #created_at="{ record }">{{ formatTime(record.created_at) }}</template>
        <template #empty><a-empty description="暂无变更" /></template>
      </a-table>
    </a-card>

    <!-- 图表区域 -->
    <div class="chart-row">
      <a-card title="工单每日趋势（创建 / 解决）" class="chart-card chart-card-wide">
        <div ref="trendChartRef" v-show="hasTrend" class="chart-container"></div>
        <a-empty v-if="!hasTrend" class="chart-empty" description="暂无工单趋势数据" />
      </a-card>
      <a-card title="资产模型分布 TOP8" class="chart-card">
        <div ref="typeChartRef" v-show="hasModelDist" class="chart-container"></div>
        <a-empty v-if="!hasModelDist" class="chart-empty" description="暂无模型统计数据" />
      </a-card>
    </div>

    <!-- 动态区域（真实数据） -->
    <div class="activity-row">
      <a-card title="最新工单" class="activity-card">
        <a-table :data="recentTickets" :columns="ticketColumns" :pagination="false" :bordered="false" size="small">
          <template #title="{ record }">
            <a-link @click="$router.push({ name: 'TicketList' })">{{ record.title }}</a-link>
          </template>
          <template #status="{ record }">
            <a-tag :color="STATUS_META[record.status]?.color || 'gray'" size="small">{{ STATUS_META[record.status]?.text || record.status }}</a-tag>
          </template>
          <template #created_at="{ record }">{{ formatTime(record.created_at) }}</template>
          <template #empty><a-empty description="暂无工单" /></template>
        </a-table>
      </a-card>
      <a-card title="处理人效能 TOP5（按完成数）" class="activity-card">
        <a-table :data="topAssignees" :columns="assigneeColumns" :pagination="false" :bordered="false" size="small">
          <template #avg_handle_minutes="{ record }">{{ fmtMin(record.avg_handle_minutes) }}</template>
          <template #avg_response_minutes="{ record }">{{ fmtMin(record.avg_response_minutes) }}</template>
          <template #empty><a-empty description="暂无已指派工单" /></template>
        </a-table>
      </a-card>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, nextTick, markRaw } from 'vue'
import { use } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { BarChart, LineChart } from 'echarts/charts'
import { TooltipComponent, LegendComponent, GridComponent } from 'echarts/components'
import {
  IconDesktop,
  IconFile,
  IconClockCircle,
  IconSafe,
  IconThunderbolt,
} from '@arco-design/web-vue/es/icon'
import { getDashboardStats } from '../../api/dashboard'
import type { IResourceStats } from '../../api/cmdb'
import { getModels } from '../../api/model'
import { getChangeLogs } from '../../api/changeLog'
import type { IChangeLog } from '../../api/changeLog'
import { getTicketStats, getTickets, getFreezes } from '../../api/ticket'
import type { ITicketStats, ITicket } from '../../api/ticket'
import { useECharts } from '../../composables/useECharts'
import {
  CHART_INK, axisTooltip, chartLegend, categoryAxis, valueAxis, areaGradient,
} from '../../utils/chart'

use([CanvasRenderer, LineChart, BarChart, TooltipComponent, LegendComponent, GridComponent])

const STATUS_META: Record<string, { text: string; color: string }> = {
  pending_approval: { text: '待审批', color: 'gold' },
  open: { text: '待处理', color: 'blue' },
  in_progress: { text: '处理中', color: 'orange' },
  resolved: { text: '已解决', color: 'green' },
  closed: { text: '已关闭', color: 'gray' },
  cancelled: { text: '已取消', color: 'red' },
}

const trendChartRef = ref<HTMLElement>()
const typeChartRef = ref<HTMLElement>()

// ========== 真实数据 ==========
const cmdbStats = ref<IResourceStats | null>(null)
const ticketStats = ref<ITicketStats | null>(null)
const activeFreezeCount = ref(0)
const recentTickets = ref<ITicket[]>([])
const modelNameMap = ref<Record<string, string>>({})

const totals = computed(() => ticketStats.value?.totals ?? {})
const hasTrend = computed(() => (ticketStats.value?.trend?.length ?? 0) > 0)
const hasModelDist = computed(() => Object.keys(cmdbStats.value?.by_model ?? {}).length > 0)

const statItems = computed(() => [
  {
    key: 'resource',
    label: '资源总数',
    value: cmdbStats.value?.total ?? '-',
    icon: markRaw(IconDesktop),
    gradient: 'linear-gradient(135deg, #1677ff, #4096ff)',
    trendText: `${Object.keys(cmdbStats.value?.by_model ?? {}).length} 个模型`,
    trendClass: 'trend-good',
  },
  {
    key: 'open',
    label: '待处理工单',
    value: (totals.value.open ?? 0) + (totals.value.pending_approval ?? 0),
    icon: markRaw(IconFile),
    gradient: 'linear-gradient(135deg, #faad14, #d48806)',
    trendText: `其中 ${totals.value.pending_approval ?? 0} 个待审批`,
    trendClass: 'trend-warn',
  },
  {
    key: 'progress',
    label: '处理中工单',
    value: totals.value.in_progress ?? 0,
    icon: markRaw(IconThunderbolt),
    gradient: 'linear-gradient(135deg, #fa8c16, #d46b08)',
    trendText: `已解决 ${totals.value.resolved ?? 0} 个`,
    trendClass: 'trend-up',
  },
  {
    key: 'resp',
    label: '平均响应（分钟）',
    value: ticketStats.value?.time.avg_response_minutes ?? '-',
    icon: markRaw(IconClockCircle),
    gradient: 'linear-gradient(135deg, #2f54eb, #597ef7)',
    trendText: `平均处理 ${ticketStats.value?.time.avg_handle_minutes ?? '-'} 分钟`,
    trendClass: 'trend-good',
  },
  {
    key: 'freeze',
    label: '活跃封禁窗口',
    value: activeFreezeCount.value,
    icon: markRaw(IconSafe),
    gradient: 'linear-gradient(135deg, #ff5252, #ff1744)',
    trendText: '变更时点管控中',
    trendClass: 'trend-warn',
  },
])

const topAssignees = computed(() => (ticketStats.value?.by_assignee ?? []).slice(0, 5))

// ========== 最近资产变更 ==========
const recentChanges = ref<IChangeLog[]>([])
const CHANGE_TYPE_META: Record<string, { text: string; color: string }> = {
  create: { text: '创建', color: 'green' },
  update: { text: '更新', color: 'blue' },
  delete: { text: '删除', color: 'red' },
  tag: { text: '标签', color: 'purple' },
}
function changeTypeMeta(t: string) { return CHANGE_TYPE_META[t] || { text: t, color: 'gray' } }

const changeColumns = [
  { title: '操作', slotName: 'change_type', width: 70 },
  { title: '对象', slotName: 'object', ellipsis: true },
  { title: '变更人', dataIndex: 'operator', width: 90 },
  { title: '时间', slotName: 'created_at', width: 130 },
]

const ticketColumns = [
  { title: '标题', slotName: 'title', ellipsis: true },
  { title: '状态', slotName: 'status', width: 90 },
  { title: '创建时间', slotName: 'created_at', width: 130 },
]

const assigneeColumns = [
  { title: '处理人', dataIndex: 'name', width: 110 },
  { title: '指派', dataIndex: 'assigned', width: 60 },
  { title: '完成', dataIndex: 'done', width: 60 },
  { title: '平均响应', slotName: 'avg_response_minutes', width: 100 },
  { title: '平均处理', slotName: 'avg_handle_minutes', width: 100 },
]

function formatTime(t: string | null) {
  if (!t) return '-'
  return new Date(t).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

function fmtMin(m: number | null): string {
  if (m === null || m === undefined) return '-'
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  const mm = Math.round(m % 60)
  if (h < 24) return mm ? `${h}h${mm}m` : `${h}h`
  return `${Math.floor(h / 24)}d${h % 24}h`
}

async function fetchAll() {
  const [cmdb, stats, freezes, tickets, models, changes] = await Promise.allSettled([
    getDashboardStats(),
    getTicketStats(),
    getFreezes(true),
    getTickets({ page: 1, page_size: 6 }),
    getModels(),
    getChangeLogs({ page: 1, page_size: 8 }),
  ])
  if (cmdb.status === 'fulfilled') cmdbStats.value = cmdb.value.data
  if (stats.status === 'fulfilled') ticketStats.value = stats.value.data
  if (freezes.status === 'fulfilled') activeFreezeCount.value = freezes.value.data.length
  if (tickets.status === 'fulfilled') recentTickets.value = tickets.value.data.items
  if (changes.status === 'fulfilled') recentChanges.value = changes.value.data.items
  if (models.status === 'fulfilled') {
    const m: Record<string, string> = {}
    models.value.data.forEach(x => { m[String(x.id)] = x.name })
    modelNameMap.value = m
  }
  await nextTick()
  renderTrendChart()
  renderTypeChart()
}

// ========== 图表 ==========
const trendChart = useECharts(trendChartRef)
const typeChart = useECharts(typeChartRef)

function renderTrendChart() {
  const trend = ticketStats.value?.trend ?? []
  if (!trend.length) return
  trendChart.setOption({
    tooltip: axisTooltip(),
    legend: chartLegend({ top: 0, right: 0, data: ['创建', '解决'] }),
    grid: { left: 8, right: 16, top: 36, bottom: 4, containLabel: true },
    xAxis: categoryAxis(trend.map(x => x.date), {
      axisLabel: {
        color: CHART_INK.muted, fontSize: 11, margin: 12, hideOverlap: true,
        formatter: (value: string) => (value.length >= 10 ? value.slice(5) : value),
      },
    }),
    yAxis: valueAxis(),
    series: [
      {
        name: '创建', type: 'line', smooth: 0.35, data: trend.map(x => x.created),
        symbol: 'circle', symbolSize: 6, showSymbol: false,
        lineStyle: { color: '#1677ff', width: 2.5 }, itemStyle: { color: '#1677ff' },
        areaStyle: { color: areaGradient('#1677ff', 0.18) },
        emphasis: { focus: 'series' },
      },
      {
        name: '解决', type: 'line', smooth: 0.35, data: trend.map(x => x.resolved),
        symbol: 'circle', symbolSize: 6, showSymbol: false,
        lineStyle: { color: '#52c41a', width: 2.5 }, itemStyle: { color: '#52c41a' },
        areaStyle: { color: areaGradient('#52c41a', 0.16) },
        emphasis: { focus: 'series' },
      },
    ],
  })
}

// 资产模型 TOP8：横向条形排名比环形图更易读（模型名长、扇区位次难辨）
function renderTypeChart() {
  const byModel = cmdbStats.value?.by_model ?? {}
  const rows = Object.entries(byModel)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .reverse()
    .map(([id, count]) => ({ name: modelNameMap.value[id] || `#${id}`, value: count }))
  if (!rows.length) return
  typeChart.setOption({
    tooltip: axisTooltip({ axisPointer: { type: 'shadow' } }),
    grid: { left: 8, right: 36, top: 8, bottom: 4, containLabel: true },
    xAxis: valueAxis(),
    yAxis: categoryAxis(rows.map(r => r.name), {
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: CHART_INK.text, fontSize: 11, margin: 10, hideOverlap: true },
    }),
    series: [{
      type: 'bar',
      data: rows.map(r => r.value),
      barWidth: 12,
      itemStyle: { color: '#1677ff', borderRadius: [0, 4, 4, 0] },
      label: { show: true, position: 'right', color: CHART_INK.muted, fontSize: 11 },
    }],
  })
}

onMounted(() => {
  fetchAll()
})
</script>

<style scoped lang="scss">
@use '../../assets/styles/variables' as *;

.dashboard {
  display: flex;
  flex-direction: column;
  gap: $spacing-lg;
}

.stat-cards {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: $spacing-md;

  @media (max-width: 1440px) {
    grid-template-columns: repeat(3, 1fr);
  }

  @media (max-width: 1280px) {
    grid-template-columns: repeat(2, 1fr);
  }
}

.stat-card {
  background: $bg-card;
  border: 1px solid $border-color;
  border-radius: $radius-md;
  padding: $spacing-lg;
  backdrop-filter: blur(12px);
  transition: all $transition-base;
  position: relative;
  overflow: hidden;

  &::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 2px;
    background: linear-gradient(90deg, transparent, $color-primary, transparent);
    opacity: 0;
    transition: opacity $transition-base;
  }

  &:hover {
    border-color: $border-glow;
    box-shadow: $shadow-glow;

    &::before {
      opacity: 1;
    }
  }
}

.stat-card-inner {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.stat-info {
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
}

.stat-label {
  font-size: $font-size-sm;
  color: $text-secondary;
}

.stat-value {
  font-size: 28px;
  font-weight: 700;
  font-family: $font-mono;
  color: $text-primary;
}

.stat-icon {
  width: 48px;
  height: 48px;
  border-radius: $radius-md;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 22px;
  color: white;
}

.stat-footer {
  margin-top: $spacing-md;
  padding-top: $spacing-sm;
  border-top: 1px solid $border-color-light;
}

.stat-trend {
  font-size: $font-size-xs;

  &.trend-up { color: $color-success; }
  &.trend-down { color: $color-success; }
  &.trend-good { color: $color-primary; }
  &.trend-warn { color: $color-warning; }
}

.chart-row {
  display: grid;
  grid-template-columns: 2fr 1fr;
  gap: $spacing-md;

  @media (max-width: 1280px) {
    grid-template-columns: 1fr;
  }
}

.chart-card {
  background: $bg-card;
  border: 1px solid $border-color;
  backdrop-filter: blur(12px);
}

.chart-container {
  height: 280px;
}

.chart-empty {
  padding: 96px 0;
}

.activity-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: $spacing-md;

  @media (max-width: 1280px) {
    grid-template-columns: 1fr;
  }
}

.activity-card {
  background: $bg-card;
  border: 1px solid $border-color;
  backdrop-filter: blur(12px);
}

// 最近资产变更单列卡（资产分层入口已移除）
.activity-card.solo { margin-bottom: $spacing-md; }
</style>
