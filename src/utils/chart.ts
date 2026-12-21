import type { EChartsCoreOption } from 'echarts/core'

/**
 * BingOps 图表统一视觉规范（白蓝浅色主题）。
 * 所有 ECharts 图表从这里取色板、坐标轴、tooltip、legend 配置，禁止在页面里散落硬编码图表色值。
 */

/** 分类色板：与白蓝主题协调的 8 色（第一个为主色蓝） */
export const CHART_PALETTE = [
  '#1677ff',
  '#13c2c2',
  '#722ed1',
  '#faad14',
  '#52c41a',
  '#f97316',
  '#eb2f96',
  '#2f54eb',
] as const

/** 图表文字与线条的中性色（不用饱和蓝做文字，避免满屏蓝字） */
export const CHART_INK = {
  title: '#1d2129',
  text: '#4e5969',
  muted: '#86909c',
  axisLine: '#e5e6eb',
  splitLine: '#f2f3f5',
  border: '#e5e6eb',
} as const

export const CHART_FONT = "'Inter', 'PingFang SC', 'Microsoft YaHei', sans-serif"

/** HTML 转义：tooltip formatter 拼接 HTML 字符串时防注入 */
export function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function tooltipBase(): Record<string, unknown> {
  return {
    backgroundColor: '#ffffff',
    borderColor: CHART_INK.border,
    borderWidth: 1,
    padding: [8, 12],
    textStyle: { color: CHART_INK.title, fontSize: 12, fontFamily: CHART_FONT },
    extraCssText: 'box-shadow: 0 6px 20px rgba(29, 57, 196, 0.12); border-radius: 8px;',
  }
}

/** 坐标轴类图表（折线 / 柱状）tooltip：白底卡片 + 虚线指示线 */
export function axisTooltip(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    trigger: 'axis',
    ...tooltipBase(),
    axisPointer: { type: 'line', lineStyle: { color: '#c9d8f5', width: 1, type: 'dashed' } },
    ...extra,
  }
}

/** 饼 / 环图 tooltip */
export function itemTooltip(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { trigger: 'item', ...tooltipBase(), ...extra }
}

/** 通用 legend 样式：小圆点 + 中性灰文字 */
export function chartLegend(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    icon: 'circle',
    itemWidth: 8,
    itemHeight: 8,
    itemGap: 18,
    textStyle: { color: CHART_INK.text, fontSize: 12, fontFamily: CHART_FONT },
    ...extra,
  }
}

/** 类目轴：隐藏刻度线、浅灰基线、标签重叠自动隐藏 */
export function categoryAxis(
  data: string[],
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    type: 'category',
    data,
    axisLine: { lineStyle: { color: CHART_INK.axisLine } },
    axisTick: { show: false },
    axisLabel: { color: CHART_INK.muted, fontSize: 11, margin: 12, hideOverlap: true },
    ...extra,
  }
}

/** 数值轴：无轴线、虚线网格 */
export function valueAxis(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    type: 'value',
    minInterval: 1,
    axisLine: { show: false },
    axisTick: { show: false },
    axisLabel: { color: CHART_INK.muted, fontSize: 11 },
    splitLine: { lineStyle: { color: CHART_INK.splitLine, type: 'dashed' } },
    ...extra,
  }
}

/** 十六进制色转 rgba（支持 3 位 / 6 位） */
export function hexToRgba(hex: string, alpha: number): string {
  const h = hex.replace('#', '')
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h
  const r = parseInt(full.slice(0, 2), 16)
  const g = parseInt(full.slice(2, 4), 16)
  const b = parseInt(full.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

/** 纵向面积渐变：顶部指定透明度、底部透明（折线图 areaStyle 用） */
export function areaGradient(color: string, fromAlpha = 0.2): Record<string, unknown> {
  return {
    type: 'linear',
    x: 0,
    y: 0,
    x2: 0,
    y2: 1,
    colorStops: [
      { offset: 0, color: hexToRgba(color, fromAlpha) },
      { offset: 1, color: hexToRgba(color, 0) },
    ],
  }
}

/** 环图扇区通用项样式：白描边分隔 + 圆角 */
export const DONUT_ITEM_STYLE: Record<string, unknown> = {
  borderColor: '#ffffff',
  borderWidth: 2,
  borderRadius: 4,
}

export type { EChartsCoreOption }
