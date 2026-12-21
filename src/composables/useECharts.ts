import { onBeforeUnmount, type Ref } from 'vue'
import * as echarts from 'echarts/core'
import type { EChartsCoreOption, EChartsType } from 'echarts/core'

/**
 * ECharts 实例生命周期封装：按需初始化、ResizeObserver 自适应（含侧栏折叠）、卸载销毁。
 * 容器 DOM 变化（v-if 重挂载）时自动重建实例，避免绑定到已脱离文档的旧节点。
 */
export function useECharts(elRef: Ref<HTMLElement | undefined>) {
  let chart: EChartsType | null = null
  let observer: ResizeObserver | null = null

  function dispose() {
    observer?.disconnect()
    observer = null
    chart?.dispose()
    chart = null
  }

  function ensure(): EChartsType | null {
    const el = elRef.value
    if (!el) return null
    if (chart && chart.getDom() !== el) dispose()
    if (!chart) {
      chart = echarts.init(el)
      observer = new ResizeObserver(() => chart?.resize())
      observer.observe(el)
    }
    return chart
  }

  /** 全量替换 option（notMerge），避免筛选切换后残留旧 series / 旧 title */
  function setOption(option: EChartsCoreOption, notMerge = true) {
    ensure()?.setOption(option, { notMerge })
  }

  function resize() {
    chart?.resize()
  }

  onBeforeUnmount(dispose)

  return { setOption, resize, dispose }
}
