<template>
  <div class="ticket-stats">
    <!-- 页头：标题 + 筛选 -->
    <div class="page-head">
      <div class="page-head-main">
        <h2 class="page-title">统计报表</h2>
        <p class="page-desc">工单处理效率与分布概览</p>
      </div>
      <a-space wrap>
        <a-range-picker v-model="dateRange" value-format="YYYY-MM-DD" allow-clear style="width: 260px" @change="fetchStats" />
        <a-select v-model="groupId" placeholder="全部处理组" allow-clear style="width: 160px" @change="fetchStats">
          <a-option v-for="g in groupOptions" :key="g.id" :value="g.id">{{ g.name }}</a-option>
        </a-select>
        <a-button @click="fetchStats">
          <template #icon><icon-refresh /></template>
        </a-button>
      </a-space>
    </div>

    <a-spin :loading="loading" style="width: 100%">
      <!-- KPI 卡片 -->
      <div class="kpi-grid">
        <div v-for="card in kpiCards" :key="card.key" class="kpi-card">
          <span class="kpi-label">
            <i class="kpi-dot" :style="{ background: card.color }" />{{ card.label }}
          </span>
          <span class="kpi-value">
            {{ card.value }}<small v-if="card.unit && card.value !== '-'">{{ card.unit }}</small>
          </span>
        </div>
      </div>

      <!-- 每日趋势 + 状态分布 -->
      <div class="panel-grid panel-grid-trend">
        <section class="panel">
          <header class="panel-head">
            <div>
              <h3 class="panel-title">每日趋势</h3>
              <p class="panel-sub">每日新建与已解决工单数</p>
            </div>
            <a-tag v-if="dateRange.length === 2" size="small" color="arcoblue">{{ dateRange[0] }} ~ {{ dateRange[1] }}</a-tag>
          </header>
          <div class="chart-wrap">
            <div ref="trendRef" v-show="hasTrend" class="chart-box chart-trend" />
            <a-empty v-if="!hasTrend" class="chart-empty" description="暂无趋势数据" />
          </div>
        </section>

        <section class="panel">
          <header class="panel-head">
            <div>
              <h3 class="panel-title">状态分布</h3>
              <p class="panel-sub">各状态工单数量与占比</p>
            </div>
          </header>
          <div v-if="statusItems.length" class="donut-wrap">
            <div ref="statusRef" class="chart-box chart-donut" />
            <ul class="donut-legend">
              <li v-for="it in statusItems" :key="it.key">
                <span class="lg-dot" :style="{ background: it.color }" />
                <span class="lg-name">{{ it.name }}</span>
                <span class="lg-val">{{ it.value }}</span>
                <span class="lg-pct">{{ it.percent }}%</span>
              </li>
            </ul>
          </div>
          <a-empty v-else class="chart-empty" description="暂无状态数据" />
        </section>
      </div>

      <!-- 分类分布 + 处理人效能 -->
      <div class="panel-grid panel-grid-assignee">
        <section class="panel">
          <header class="panel-head">
            <div>
              <h3 class="panel-title">分类分布</h3>
              <p class="panel-sub">按服务目录分类统计工单数</p>
            </div>
          </header>
          <div v-if="categoryItems.length" class="donut-wrap">
            <div ref="categoryRef" class="chart-box chart-donut" />
            <ul class="donut-legend">
              <li v-for="it in categoryItems" :key="it.key">
                <span class="lg-dot" :style="{ background: it.color }" />
                <span class="lg-name" :title="it.name">{{ it.name }}</span>
                <span class="lg-val">{{ it.value }}</span>
                <span class="lg-pct">{{ it.percent }}%</span>
              </li>
            </ul>
          </div>
          <a-empty v-else class="chart-empty" description="暂无分类数据" />
        </section>

        <section class="panel">
          <header class="panel-head">
            <div>
              <h3 class="panel-title">处理人效能</h3>
              <p class="panel-sub">按已完成工单数排序</p>
            </div>
          </header>
          <a-table
            :data="stats?.by_assignee ?? []"
            :pagination="false"
            :bordered="false"
            size="small"
            row-key="user_id"
            :columns="assigneeColumns"
          >
            <template #name="{ record }">{{ record.name || `用户 #${record.user_id}` }}</template>
            <template #completion="{ record }">
              <div class="rate-cell">
                <a-progress :percent="doneRate(record)" size="mini" :show-text="false" />
                <span class="rate-text">{{ Math.round(doneRate(record) * 100) }}%</span>
              </div>
            </template>
            <template #avg_response_minutes="{ record }">{{ fmtMin(record.avg_response_minutes) }}</template>
            <template #avg_handle_minutes="{ record }">{{ fmtMin(record.avg_handle_minutes) }}</template>
            <template #empty><a-empty description="暂无已指派工单数据" /></template>
          </a-table>
        </section>
      </div>
    </a-spin>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, nextTick } from 'vue'
import { IconRefresh } from '@arco-design/web-vue/es/icon'
import { use } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { LineChart, PieChart } from 'echarts/charts'
import { TooltipComponent, LegendComponent, GridComponent, TitleComponent } from 'echarts/components'
import * as ticketApi from '../../api/ticket'
import type { ITicketStats, IAssigneeStat } from '../../api/ticket'
import * as metaApi from '../../api/ticketMeta'
import type { ITicketGroup } from '../../api/ticketMeta'
import { useECharts } from '../../composables/useECharts'
import {
  CHART_PALETTE, CHART_INK, CHART_FONT, DONUT_ITEM_STYLE,
  axisTooltip, itemTooltip, chartLegend, categoryAxis, valueAxis, areaGradient, escapeHtml,
} from '../../utils/chart'

use([CanvasRenderer, LineChart, PieChart, TooltipComponent, LegendComponent, GridComponent, TitleComponent])

const STATUS_META: Record<string, { text: string; color: string }> = {
  pending_approval: { text: '待审批', color: '#faad14' },
  open: { text: '待处理', color: '#1677ff' },
  in_progress: { text: '处理中', color: '#fa8c16' },
  resolved: { text: '已解决', color: '#52c41a' },
  closed: { text: '已关闭', color: '#86909c' },
  cancelled: { text: '已取消', color: '#f5222d' },
}
const STATUS_ORDER = ['pending_approval', 'open', 'in_progress', 'resolved', 'closed', 'cancelled'] as const

interface IDonutItem {
  key: string
  name: string
  value: number
  percent: number
  color: string
}

interface IKpiCard {
  key: string
  label: string
  value: number | string
  unit?: string
  color: string
}

const loading = ref(false)
const stats = ref<ITicketStats | null>(null)
const dateRange = ref<string[]>([])
const groupId = ref<number | undefined>()
const groupOptions = ref<ITicketGroup[]>([])

function roundMinutes(m: number | null | undefined): number | string {
  if (m === null || m === undefined) return '-'
  return Math.round(m * 10) / 10
}

const kpiCards = computed<IKpiCard[]>(() => {
  const t = stats.value?.totals
  const time = stats.value?.time
  const n = (key: string) => (t ? Number(t[key] ?? 0) : '-')
  return [
    { key: 'total', label: '工单总数', value: t ? Number(t.total ?? 0) : '-', color: '#1677ff' },
    { key: 'pending_approval', label: '待审批', value: n('pending_approval'), color: STATUS_META.pending_approval.color },
    { key: 'open', label: '待处理', value: n('open'), color: STATUS_META.open.color },
    { key: 'in_progress', label: '处理中', value: n('in_progress'), color: STATUS_META.in_progress.color },
    { key: 'resolved', label: '已解决', value: n('resolved'), color: STATUS_META.resolved.color },
    { key: 'closed', label: '已关闭', value: n('closed'), color: STATUS_META.closed.color },
    { key: 'avg_response', label: '平均响应', value: roundMinutes(time?.avg_response_minutes), unit: '分钟', color: '#13c2c2' },
    { key: 'avg_handle', label: '平均处理', value: roundMinutes(time?.avg_handle_minutes), unit: '分钟', color: '#2f54eb' },
  ]
})

const statusItems = computed<IDonutItem[]>(() => {
  const totals = stats.value?.totals ?? {}
  const list = STATUS_ORDER
    .map((key) => {
      const meta = STATUS_META[key]
      return { key, name: meta.text, value: Number(totals[key] ?? 0), color: meta.color }
    })
    .filter((it) => it.value > 0)
  const sum = list.reduce((acc, it) => acc + it.value, 0) || 1
  return list.map((it) => ({ ...it, percent: Math.round((it.value / sum) * 1000) / 10 }))
})

// 分类过多时只展示前 7 名，其余合并为「其他」，避免扇区过碎、图例过长
const CATEGORY_TOP = 7
const categoryItems = computed<IDonutItem[]>(() => {
  const raw = [...(stats.value?.by_category ?? [])]
    .filter((c) => c.total > 0)
    .sort((a, b) => b.total - a.total)
  if (!raw.length) return []
  const total = raw.reduce((acc, c) => acc + c.total, 0) || 1
  const head = raw.slice(0, CATEGORY_TOP)
  const tail = raw.slice(CATEGORY_TOP)
  const merged = tail.length
    ? [...head, { category: `其他（${tail.length} 类）`, total: tail.reduce((acc, c) => acc + c.total, 0) }]
    : head
  return merged.map((c, idx) => ({
    key: c.category || `cat-${idx}`,
    name: c.category || '未分类',
    value: c.total,
    percent: Math.round((c.total / total) * 1000) / 10,
    color: CHART_PALETTE[idx % CHART_PALETTE.length],
  }))
})

const hasTrend = computed(() => (stats.value?.trend?.length ?? 0) > 0)

const assigneeColumns = [
  { title: '处理人', slotName: 'name', width: 150 },
  { title: '被指派', dataIndex: 'assigned', width: 84, align: 'right' as const },
  { title: '已完成', dataIndex: 'done', width: 84, align: 'right' as const },
  { title: '完成率', slotName: 'completion' },
  { title: '平均响应', slotName: 'avg_response_minutes', width: 120, align: 'right' as const },
  { title: '平均处理', slotName: 'avg_handle_minutes', width: 120, align: 'right' as const },
]

function doneRate(record: IAssigneeStat): number {
  if (!record.assigned) return 0
  return Math.min(1, record.done / record.assigned)
}

function fmtMin(m: number | null): string {
  if (m === null || m === undefined) return '-'
  if (m < 60) return `${m}分钟`
  const h = Math.floor(m / 60)
  const mm = Math.round(m % 60)
  if (h < 24) return mm ? `${h}小时${mm}分` : `${h}小时`
  return `${Math.floor(h / 24)}天${h % 24}小时`
}

// 后端 date_to 为排他边界，选择含尾日需 +1 天
function nextDay(d: string): string {
  const dt = new Date(`${d}T00:00:00Z`)
  dt.setUTCDate(dt.getUTCDate() + 1)
  return dt.toISOString().slice(0, 10)
}

async function fetchStats() {
  loading.value = true
  try {
    stats.value = (await ticketApi.getTicketStats({
      date_from: dateRange.value?.[0] || undefined,
      date_to: dateRange.value?.[1] ? nextDay(dateRange.value[1]) : undefined,
      group_id: groupId.value,
    })).data
    await nextTick()
    renderCharts()
  } catch { /* 拦截器已提示 */ } finally { loading.value = false }
}

// ========== 图表 ==========
const trendRef = ref<HTMLElement>()
const statusRef = ref<HTMLElement>()
const categoryRef = ref<HTMLElement>()
const trendChart = useECharts(trendRef)
const statusChart = useECharts(statusRef)
const categoryChart = useECharts(categoryRef)

function renderCharts() {
  if (!stats.value) return
  renderTrend()
  renderStatus()
  renderCategory()
}

function renderTrend() {
  const trend = stats.value?.trend ?? []
  if (!trend.length) return
  const createdColor = '#1677ff'
  const resolvedColor = '#52c41a'
  trendChart.setOption({
    tooltip: axisTooltip({
      formatter: (params: unknown) => {
        const rows = Array.isArray(params)
          ? (params as Array<{ axisValue: string; seriesName: string; value: number; color: string }>)
          : []
        if (!rows.length) return ''
        const head = `<div style="color:${CHART_INK.muted};font-size:12px">${escapeHtml(rows[0].axisValue)}</div>`
        const body = rows.map((p) =>
          '<div style="display:flex;align-items:center;gap:6px;margin-top:4px;font-size:12px">' +
          `<span style="width:8px;height:8px;border-radius:50%;background:${p.color};flex-shrink:0"></span>` +
          `<span style="color:${CHART_INK.text}">${escapeHtml(p.seriesName)}</span>` +
          `<b style="margin-left:auto;padding-left:18px;color:${CHART_INK.title}">${p.value ?? 0}</b></div>`,
        ).join('')
        return `<div>${head}${body}</div>`
      },
    }),
    legend: chartLegend({ top: 0, right: 0, data: ['创建', '解决'] }),
    grid: { left: 8, right: 16, top: 36, bottom: 4, containLabel: true },
    xAxis: categoryAxis(trend.map((t) => t.date), {
      axisLabel: {
        color: CHART_INK.muted, fontSize: 11, margin: 12, hideOverlap: true,
        formatter: (value: string) => (value.length >= 10 ? value.slice(5) : value),
      },
    }),
    yAxis: valueAxis(),
    series: [
      {
        name: '创建', type: 'line', data: trend.map((t) => t.created),
        smooth: 0.35, symbol: 'circle', symbolSize: 6, showSymbol: false,
        lineStyle: { width: 2.5, color: createdColor },
        itemStyle: { color: createdColor },
        areaStyle: { color: areaGradient(createdColor, 0.18) },
        emphasis: { focus: 'series' },
      },
      {
        name: '解决', type: 'line', data: trend.map((t) => t.resolved),
        smooth: 0.35, symbol: 'circle', symbolSize: 6, showSymbol: false,
        lineStyle: { width: 2.5, color: resolvedColor },
        itemStyle: { color: resolvedColor },
        areaStyle: { color: areaGradient(resolvedColor, 0.16) },
        emphasis: { focus: 'series' },
      },
    ],
  })
}

// 环图公共 option：隐藏外置标签（避免小扇区标签重叠），中心显示总数，明细走右侧图例
function donutOption(items: IDonutItem[], centerSubtext: string): Record<string, unknown> {
  const total = items.reduce((acc, it) => acc + it.value, 0)
  return {
    tooltip: itemTooltip({ formatter: '{b}：{c} 个（{d}%）' }),
    title: {
      text: String(total),
      subtext: centerSubtext,
      left: 'center',
      top: 'middle',
      textStyle: { fontSize: 24, fontWeight: 700, color: CHART_INK.title, fontFamily: CHART_FONT },
      subtextStyle: { fontSize: 12, color: CHART_INK.muted, fontFamily: CHART_FONT },
    },
    series: [{
      type: 'pie',
      radius: ['62%', '82%'],
      center: ['50%', '50%'],
      avoidLabelOverlap: true,
      label: { show: false },
      labelLine: { show: false },
      itemStyle: { ...DONUT_ITEM_STYLE },
      emphasis: { scale: true, scaleSize: 4 },
      data: items.map((it) => ({ name: it.name, value: it.value, itemStyle: { color: it.color } })),
    }],
  }
}

function renderStatus() {
  if (!statusItems.value.length) return
  statusChart.setOption(donutOption(statusItems.value, '工单总数'))
}

function renderCategory() {
  if (!categoryItems.value.length) return
  categoryChart.setOption(donutOption(categoryItems.value, '分类总数'))
}

onMounted(() => {
  metaApi.getGroups().then((res) => { groupOptions.value = res.data }).catch(() => { /* ignore */ })
  fetchStats()
})
</script>

<style scoped lang="scss">
@use '../../assets/styles/variables' as *;

.ticket-stats {
  display: flex;
  flex-direction: column;
  gap: $spacing-md;
}

.page-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-md;
  flex-wrap: wrap;
  padding: $spacing-md $spacing-lg;
  background: $bg-card;
  border: 1px solid $border-color-light;
  border-radius: $radius-md;
}

.page-title {
  margin: 0;
  font-size: $font-size-lg;
  font-weight: 600;
  color: $text-primary;
}

.page-desc {
  margin: 2px 0 0;
  font-size: $font-size-xs;
  color: $text-hint;
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: $spacing-md;
  margin-bottom: $spacing-md;

  @media (max-width: 1200px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.kpi-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 14px 18px;
  background: $bg-card;
  border: 1px solid $border-color-light;
  border-radius: $radius-md;
  transition: border-color $transition-fast, box-shadow $transition-fast;

  &:hover {
    border-color: $border-glow;
    box-shadow: 0 4px 16px rgba(22, 119, 255, 0.08);
  }
}

.kpi-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: $font-size-xs;
  color: $text-hint;
}

.kpi-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex-shrink: 0;
}

.kpi-value {
  font-size: 26px;
  font-weight: 700;
  line-height: 1.2;
  color: $text-body;
  font-variant-numeric: tabular-nums;

  small {
    margin-left: 4px;
    font-size: $font-size-xs;
    font-weight: 400;
    color: $text-hint;
  }
}

.panel-grid {
  display: grid;
  gap: $spacing-md;
  margin-bottom: $spacing-md;
}

.panel-grid-trend { grid-template-columns: minmax(0, 1.7fr) minmax(0, 1fr); }
.panel-grid-assignee { grid-template-columns: minmax(0, 1fr) minmax(0, 1.7fr); }

@media (max-width: 1280px) {
  .panel-grid-trend,
  .panel-grid-assignee {
    grid-template-columns: minmax(0, 1fr);
  }
}

.panel {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: $spacing-md $spacing-lg $spacing-lg;
  background: $bg-card;
  border: 1px solid $border-color-light;
  border-radius: $radius-md;
}

.panel-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: $spacing-sm;
  margin-bottom: $spacing-sm;
}

.panel-title {
  margin: 0;
  font-size: $font-size-base;
  font-weight: 600;
  color: $text-primary;
}

.panel-sub {
  margin: 2px 0 0;
  font-size: $font-size-xs;
  color: $text-hint;
}

.chart-wrap {
  position: relative;
  flex: 1;
  min-height: 300px;
}

.chart-box { width: 100%; }
.chart-trend { height: 300px; }
.chart-donut { height: 240px; flex: 1 1 160px; min-width: 140px; }
.chart-empty { padding: 48px 0; }

.donut-wrap {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
  flex: 1;
  min-height: 300px;
}

.donut-legend {
  list-style: none;
  margin: 0;
  padding: 0;
  flex: 0 1 190px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;

  li {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: $font-size-xs;
    line-height: 1.4;
  }
}

.lg-dot {
  width: 8px;
  height: 8px;
  border-radius: 2px;
  flex-shrink: 0;
}

.lg-name {
  flex: 1;
  min-width: 0;
  color: $text-body;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.lg-val {
  color: $text-body;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.lg-pct {
  width: 42px;
  text-align: right;
  color: $text-hint;
  font-variant-numeric: tabular-nums;
}

.rate-cell {
  display: flex;
  align-items: center;
  gap: 8px;

  :deep(.arco-progress) { flex: 1; min-width: 60px; }
}

.rate-text {
  width: 38px;
  text-align: right;
  font-size: $font-size-xs;
  color: $text-hint;
  font-variant-numeric: tabular-nums;
}
</style>
