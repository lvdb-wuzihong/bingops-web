<template>
  <div class="app-topology">
    <a-card :bordered="false" class="list-card">
      <div class="topo-header">
        <a-space size="medium" wrap>
          <a-button @click="router.push({ name: 'BusinessAppList' })">
            <template #icon><icon-left /></template>返回列表
          </a-button>
          <span class="panel-title">应用关系视图<span v-if="appName" class="app-name"> - {{ appName }}</span></span>
          <!-- 环境筛选：按环境标签过滤资源节点（后端 ?env=）；候选来自标签定义 env 允许值 -->
          <a-select v-model="envFilter" size="small" placeholder="全部环境" allow-clear style="width: 120px">
            <a-option v-for="e in envOptions" :key="e" :value="e">{{ e }}</a-option>
          </a-select>
          <a-space size="mini">
            <a-tooltip content="缩小">
              <a-button size="small" @click="zoomOut"><template #icon><icon-zoom-out /></template></a-button>
            </a-tooltip>
            <a-tooltip content="放大">
              <a-button size="small" @click="zoomIn"><template #icon><icon-zoom-in /></template></a-button>
            </a-tooltip>
            <a-button size="small" @click="fitView">
              <template #icon><icon-fullscreen /></template>适配视图
            </a-button>
          </a-space>
        </a-space>
        <a-space size="small" wrap>
          <template v-if="topo">
            <a-tag size="small" color="arcoblue">依赖 {{ relCount('depends_on') }}</a-tag>
            <a-tag size="small" color="green">被依赖 {{ relCount('depended_by') }}</a-tag>
            <a-tag size="small" color="gold">外部 {{ relCount('external_dependency') }}</a-tag>
            <a-tag size="small" color="gray">承载资源 {{ relCount('hosts_resource') }}</a-tag>
            <a-tag v-if="relCount('shared_resource')" size="small" color="orangered">共享 {{ relCount('shared_resource') }}</a-tag>
          </template>
        </a-space>
      </div>

      <a-spin :loading="loading" style="width: 100%">
        <div ref="chartRef" class="app-topo-chart"></div>
        <p class="topo-tip">
          默认 1:1 渲染保证文字可读，超宽时拖拽平移或点「适配视图」总览；实线 = 依赖 / 被依赖 / 承载，橙色虚线 = 共享资源（存储级耦合信号）。
        </p>
      </a-spin>
    </a-card>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { IconLeft, IconFullscreen, IconZoomIn, IconZoomOut } from '@arco-design/web-vue/es/icon'
import { BaseNode, ExtensionCategory, Graph, register } from '@antv/g6'
import type { DisplayObject, Group } from '@antv/g'
import type { BaseNodeStyleProps, EdgeData, ElementDatum, IElementEvent, NodeData } from '@antv/g6'
import { getAppTopology } from '../../api/app'
import type { AppTopologyRelation, IAppTopologyData, IAppTopologyEdge, IAppTopologyNode } from '../../api/app'
import { iconUriFor } from '../../assets/brand-icons'
import { MODEL_LAYER_MAP } from '../../types/model'
import { getTagDefinitions } from '../../api/tag'
import { escapeHtml } from '../../utils/chart'

const route = useRoute()
const router = useRouter()

// ── BlueKing 式卡片节点（应用拓扑版：左侧类型色条 + 图标块 + 两行文字） ──
const CARD_W = 216
const CARD_H = 52
const ICON_BLOCK = 32

type AppCardAttributes = Required<BaseNodeStyleProps> & {
  color: string
  isCenter: boolean
  name: string
  subText: string
  iconUri: string | null
  iconChar: string
  iconFill: string
  shared: boolean
}

class AppCardNode extends BaseNode {
  static type = 'app-card-node'

  protected drawKeyShape(attributes: AppCardAttributes, container: Group): DisplayObject | undefined {
    const { color, isCenter, name, subText, iconUri, iconChar, iconFill, shared } = attributes
    const textX = -CARD_W / 2 + 8 + ICON_BLOCK + 10
    const key = this.upsert('key', 'rect', {
      x: -CARD_W / 2,
      y: -CARD_H / 2,
      width: CARD_W,
      height: CARD_H,
      fill: isCenter ? '#f2f7ff' : '#ffffff',
      stroke: isCenter ? '#1677ff' : shared ? '#f77234' : '#e5e8ef',
      lineWidth: isCenter ? 2 : 1,
      lineDash: shared ? [5, 3] : undefined,
      radius: 10,
      shadowColor: isCenter ? 'rgba(22, 119, 255, 0.18)' : 'rgba(15, 23, 42, 0.08)',
      shadowBlur: isCenter ? 16 : 6,
      shadowOffsetY: 2,
    }, container)
    // 左侧类型色条
    this.upsert('accent', 'rect', {
      x: -CARD_W / 2 + 1,
      y: -CARD_H / 2 + 10,
      width: 3,
      height: CARD_H - 20,
      fill: isCenter ? '#1677ff' : shared ? '#f77234' : color,
      radius: 2,
    }, container)
    // 左侧类型图标块：品牌 SVG（资源）或类型首字（应用/外部）
    this.upsert('icon-block', 'rect', {
      x: -CARD_W / 2 + 8,
      y: -ICON_BLOCK / 2,
      width: ICON_BLOCK,
      height: ICON_BLOCK,
      fill: iconFill,
      radius: 6,
    }, container)
    if (iconUri) {
      this.upsert('icon-img', 'image', {
        x: -CARD_W / 2 + 8 + (ICON_BLOCK - 22) / 2,
        y: -11,
        width: 22,
        height: 22,
        src: iconUri,
      }, container)
    } else {
      this.upsert('icon-char', 'text', {
        text: iconChar,
        x: -CARD_W / 2 + 8 + ICON_BLOCK / 2,
        y: 0,
        fontSize: 13,
        fontWeight: 700,
        fill: color,
        textAlign: 'center',
        textBaseline: 'middle',
      }, container)
    }
    // 右侧两行：名称（粗）+ 副行（编码/分层，灰色）
    this.upsert('name-text', 'text', {
      text: name.length > 11 ? `${name.slice(0, 11)}…` : name,
      x: textX,
      y: -8,
      fontSize: 13,
      fontWeight: isCenter ? 700 : 600,
      fill: isCenter ? '#0958d9' : '#1d2129',
      textAlign: 'start',
      textBaseline: 'middle',
    }, container)
    this.upsert('sub-text', 'text', {
      text: subText.length > 14 ? `${subText.slice(0, 14)}…` : subText,
      x: textX,
      y: 11,
      fontSize: 11,
      fill: shared ? '#f77234' : '#86909c',
      textAlign: 'start',
      textBaseline: 'middle',
    }, container)
    return key
  }
}

register(ExtensionCategory.NODE, 'app-card-node', AppCardNode)

// ── 数据与渲染 ──
const loading = ref(false)
const topo = ref<IAppTopologyData | null>(null)
const chartRef = ref<HTMLElement>()
let graph: Graph | null = null

// 环境筛选：候选 = 标签定义 env 允许值；切换时带 ?env= 重拉拓扑
const envFilter = ref<string | undefined>()
const envOptions = ref<string[]>([])

const appName = computed(() => topo.value?.nodes.find(n => n.is_center)?.name || '')

function relCount(r: AppTopologyRelation): number {
  return topo.value?.edges.filter(e => e.relation === r).length ?? 0
}

const EDGE_META: Record<AppTopologyRelation, { stroke: string; dashed: boolean; label: string }> = {
  depends_on: { stroke: '#8aaef5', dashed: false, label: '依赖' },
  depended_by: { stroke: '#7fcfa8', dashed: false, label: '被依赖' },
  external_dependency: { stroke: '#f2c46d', dashed: false, label: '外部依赖' },
  hosts_resource: { stroke: '#c9cdd4', dashed: false, label: '承载' },
  shared_resource: { stroke: '#f7a76c', dashed: true, label: '共享' },
}

function nodeSubText(n: IAppTopologyNode): string {
  if (n.type === 'app') return n.app_code || '应用'
  if (n.type === 'external') return '外部依赖'
  const parts = [n.layer ? (MODEL_LAYER_MAP[n.layer]?.text || n.layer) : '资源']
  // 未打 env 标签 = 不区分环境（任何环境视角下都存在），比 "-" 更有信息量
  parts.push(n.env ?? '跨环境')
  if (n.shared) parts.push('共享')
  return parts.join(' · ')
}

function nodeIcon(n: IAppTopologyNode): { uri: string | null; char: string; fill: string } {
  if (n.type === 'resource') {
    const uri = iconUriFor(n)
    if (uri) return { uri, char: '', fill: 'rgba(0, 0, 0, 0.03)' }
    return { uri: null, char: '资', fill: 'rgba(0, 0, 0, 0.05)' }
  }
  if (n.type === 'external') return { uri: null, char: '外', fill: 'rgba(246, 189, 22, 0.18)' }
  return { uri: null, char: '应', fill: 'rgba(22, 119, 255, 0.12)' }
}

function nodeColor(n: IAppTopologyNode): string {
  if (n.type === 'app') return '#1677ff'
  if (n.type === 'external') return '#f6bd16'
  return '#5b8ff9'
}

function toGraphData(topoData: IAppTopologyData) {
  return {
    nodes: topoData.nodes.map((n) => ({
      id: n.id,
      data: {
        info: n,
        color: nodeColor(n),
        isCenter: !!n.is_center,
        name: n.name,
        subText: nodeSubText(n),
        iconUri: nodeIcon(n).uri,
        iconChar: nodeIcon(n).char,
        iconFill: nodeIcon(n).fill,
        shared: !!n.shared,
      },
    })),
    edges: topoData.edges.map((e, idx) => {
      // 外部依赖反转为 external→app，使外部系统分层在顶部
      let source = e.source
      let target = e.target
      if (e.relation === 'external_dependency') {
        source = e.target
        target = e.source
      }
      return {
        id: `${e.relation}-${idx}`,
        source: String(source),
        target: String(target),
        data: { info: e },
      }
    }),
  }
}

function nodeTooltip(n: IAppTopologyNode): string {
  const row = (label: string, value: string) =>
    '<div style="display:flex;gap:12px;margin-top:4px;font-size:12px;line-height:18px">' +
    `<span style="color:#86909c;flex-shrink:0">${label}</span>` +
    `<span style="color:#1d2129">${escapeHtml(value)}</span></div>`
  const head = `<div style="font-size:13px;font-weight:600;color:#1d2129;line-height:20px">${escapeHtml(n.name)}</div>`
  if (n.type === 'app') {
    return head + row('编码', n.app_code || '-') + row('负责人', n.owner || '-')
  }
  if (n.type === 'external') {
    return head + row('类型', '外部依赖') + (n.url ? row('地址', n.url) : '')
  }
  let html = head +
    row('模型', n.model_code || '-') +
    row('分层', n.layer ? (MODEL_LAYER_MAP[n.layer]?.text || n.layer) : '-') +
    row('厂商', n.provider || '-') +
    row('环境', n.env || '跨环境')
  if (n.shared) html += '<div style="margin-top:4px;font-size:12px;color:#f77234">该资源被多个应用共享</div>'
  return html
}

function edgeTooltip(e: IAppTopologyEdge): string {
  return `<div style="font-size:13px;font-weight:600;color:#1d2129;line-height:20px">${EDGE_META[e.relation].label}</div>` +
    (e.note ? `<div style="margin-top:4px;font-size:12px;color:#4e5969">${escapeHtml(e.note)}</div>` : '')
}

function renderGraph() {
  if (!chartRef.value || !topo.value) return
  graph?.destroy()
  graph = new Graph({
    container: chartRef.value,
    autoResize: true,
    // 不用 autoFit：view/center 各档位都会把超宽图整图缩进视口导致文字不可读；
    // render 后强制 zoomTo(1) + fitCenter：卡片 1:1、中心应用居中，两侧溢出由拖拽查看
    padding: 24,
    data: toGraphData(topo.value),
    node: {
      type: 'app-card-node',
      style: (d: NodeData) => {
        const data = d.data as {
          color: string; isCenter: boolean; name: string; subText: string
          iconUri: string | null; iconChar: string; iconFill: string; shared: boolean
        }
        return {
          size: [CARD_W, CARD_H],
          color: data.color,
          isCenter: data.isCenter,
          name: data.name,
          subText: data.subText,
          iconUri: data.iconUri,
          iconChar: data.iconChar,
          iconFill: data.iconFill,
          shared: data.shared,
          icon: false,
          label: false,
          badge: false,
        }
      },
      state: {
        active: { halo: true },
        dim: { fillOpacity: 0.15, strokeOpacity: 0.15, shadowBlur: 0 },
      },
    },
    edge: {
      type: 'cubic-vertical',
      style: (d: EdgeData) => {
        const { info } = d.data as { info: IAppTopologyEdge }
        const meta = EDGE_META[info.relation]
        return {
          stroke: meta.stroke,
          lineWidth: 1.5,
          lineDash: meta.dashed ? [5, 4] : undefined,
          endArrow: true,
          endArrowSize: 7,
          endArrowFill: meta.stroke,
          labelText: meta.label,
          labelFontSize: 10,
          labelFill: '#86909c',
          labelBackground: true,
          labelBackgroundFill: 'rgba(255, 255, 255, 0.92)',
          labelBackgroundRadius: 4,
          labelPadding: [2, 6],
        }
      },
      state: {
        active: { lineWidth: 2.5 },
        dim: { strokeOpacity: 0.2, labelFillOpacity: 0.2 },
      },
    },
    // BlueKing 式泳道：外部系统在顶、应用居中、承载资源在底（边方向已在 toGraphData 归一）
    layout: {
      type: 'antv-dagre',
      rankdir: 'TB',
      nodesep: 24,
      ranksep: 72,
      animation: true,
    },
    behaviors: [
      'drag-canvas',
      'zoom-canvas',
      'drag-element',
      { type: 'hover-activate', degree: 1, direction: 'both', inactiveState: 'dim' },
    ],
    plugins: [{
      type: 'tooltip',
      key: 'app-topo-tooltip',
      getContent: async (event: IElementEvent, items: ElementDatum[]) => {
        const datum = items[0]
        if (!datum?.data) return ''
        if (event.targetType === 'node') return nodeTooltip((datum.data as { info: IAppTopologyNode }).info)
        return edgeTooltip((datum.data as { info: IAppTopologyEdge }).info)
      },
    }],
  })
  // 强制 1:1 渲染后把图心对准视口中心；超宽部分拖拽平移查看，「适配视图」按钮做总览
  graph.render().then(async () => {
    await graph!.zoomTo(1)
    await graph!.fitCenter()
  })
}

function fitView() {
  graph?.fitView()
}

async function zoomIn() {
  await graph?.zoomBy(1.2)
}

async function zoomOut() {
  await graph?.zoomBy(1 / 1.2)
}

const appId = computed(() => Number(route.params.id))

async function fetchAll() {
  if (!appId.value) return
  loading.value = true
  envFilter.value = undefined
  try {
    // 并发：拓扑（全部环境）+ 环境候选（标签定义 env 允许值，与流水线编辑器同源）
    const [topoRes, tagDefs] = await Promise.all([
      getAppTopology(appId.value),
      getTagDefinitions({ page: 1, page_size: 100 }).catch(() => null),
    ])
    topo.value = topoRes.data
    envOptions.value = tagDefs?.data.items.find(d => d.tag_key === 'env')?.allowed_values ?? []
    await nextTick()
    renderGraph()
  } catch { /* 拦截器已提示 */ } finally { loading.value = false }
}

// 切换环境：带 ?env= 重拉资源节点（应用/外部节点不受环境影响）
watch(envFilter, async () => {
  if (!appId.value) return
  loading.value = true
  try {
    topo.value = (await getAppTopology(appId.value, envFilter.value)).data
    await nextTick()
    renderGraph()
  } catch { /* 拦截器已提示 */ } finally { loading.value = false }
})

onMounted(fetchAll)
</script>

<style scoped lang="scss">
@use '../../assets/styles/variables' as *;

.topo-header {
  display: flex; justify-content: space-between; align-items: center;
  gap: $spacing-sm; flex-wrap: wrap;
  margin-bottom: $spacing-md;
}
.panel-title { font-size: $font-size-lg; font-weight: 600; color: $text-primary; }
.app-name { font-weight: 500; }

.app-topo-chart {
  width: 100%;
  // 全内容区高度自适应（页面形态优于抽屉的核心收益）
  height: calc(100vh - 300px);
  min-height: 560px;
  background-color: #fbfcff;
  background-image: radial-gradient(#e2e8f6 1px, transparent 1px);
  background-size: 20px 20px;
  border: 1px solid $border-color-light;
  border-radius: $radius-md;
  overflow: hidden;
}
.topo-tip { margin: $spacing-xs 0 0; font-size: $font-size-xs; color: $text-hint; }
</style>
