<template>
  <div class="relation-view">
    <!-- 视图切换 -->
    <div class="view-switch">
      <a-radio-group v-model="viewMode" type="button" size="small">
        <a-radio value="graph">拓扑图</a-radio>
        <a-radio value="list">列表管理</a-radio>
      </a-radio-group>
    </div>

    <!-- 拓扑图：语义分组侧栏 + 层次布局卡片节点 -->
    <div v-show="viewMode === 'graph'" class="topo-body">
      <aside class="topo-sidebar">
        <div class="side-head">
          <span class="side-title">关联关系</span>
          <span v-if="topoData" class="side-count">{{ topoData.edges.length }} 条</span>
        </div>
        <template v-if="centerRelationGroups.length">
          <div v-for="g in centerRelationGroups" :key="g.label" class="rel-group">
            <div class="rel-group-label">{{ g.label }}</div>
            <div v-for="item in g.items" :key="item.modelName" class="rel-group-item">
              <span class="rel-dot" :style="{ background: item.color }" />
              <span class="rel-model" :title="item.modelName">{{ item.modelName }}</span>
              <span class="rel-count">{{ item.count }}</span>
            </div>
          </div>
        </template>
        <div v-else class="side-empty">
          <p>当前资源暂无直接关系</p>
          <span>可从「列表管理」手动添加从属 / 关联</span>
        </div>

        <div class="edge-legend">
          <div class="edge-legend-title">关系类型</div>
          <div class="edge-legend-item"><i class="edge-swatch belongs" />从属关系（宿主 → 子级）</div>
          <div class="edge-legend-item"><i class="edge-swatch relates" />关联关系（当前 ↔ 对端）</div>
        </div>
      </aside>

      <div class="topo-main">
        <div class="graph-toolbar">
          <div class="toolbar-left">
            <a-tag v-if="topoData?.truncated" color="orangered" size="small">高扇出截断，仅展示部分邻居</a-tag>
            <span class="toolbar-label">展开深度</span>
            <a-select v-model="depth" size="small" style="width: 72px" @change="fetchTopology">
              <a-option :value="1">1 层</a-option>
              <a-option :value="2">2 层</a-option>
              <a-option :value="3">3 层</a-option>
            </a-select>
            <a-button size="small" @click="fetchTopology">
              <template #icon><icon-refresh /></template>
            </a-button>
          </div>
          <a-space size="mini">
            <a-tooltip content="放大">
              <a-button size="small" @click="zoomIn"><template #icon><icon-zoom-in /></template></a-button>
            </a-tooltip>
            <a-tooltip content="缩小">
              <a-button size="small" @click="zoomOut"><template #icon><icon-zoom-out /></template></a-button>
            </a-tooltip>
            <a-tooltip content="适配画布">
              <a-button size="small" @click="fitGraph"><template #icon><icon-fullscreen /></template></a-button>
            </a-tooltip>
          </a-space>
        </div>
        <div class="canvas-shell">
          <a-spin :loading="topoLoading" style="width: 100%">
            <div ref="graphRef" class="topo-chart"></div>
          </a-spin>
          <div v-if="!topoLoading && !hasTopoNodes" class="canvas-empty">
            <a-empty description="暂无关系拓扑数据" />
          </div>
        </div>
        <p class="graph-tip">拖拽平移 · 滚轮缩放 · 双击节点展开一度关系；宿主在左、子级与关联在右，节点副行为模型名称，右上角圆点为资源状态。</p>
      </div>
    </div>

    <!-- 列表管理 -->
    <div v-show="viewMode === 'list'">
      <!-- 从属关系 -->
      <div class="relation-section">
        <div class="section-header">
          <h4>从属关系 (Belongs-To)</h4>
          <a-button type="primary" size="small" @click="showBelongsToModal = true">
            <template #icon><icon-plus /></template>添加从属
          </a-button>
        </div>
        <a-row :gutter="16">
          <a-col :span="12">
            <a-card :bordered="false" title="上级 (Parents)" size="small">
              <a-table :data="parents" :columns="parentColumns" :pagination="false" :loading="parentsLoading" size="small" row-key="id">
                <template #parent_name="{ record }">
                  <a-link @click="$router.push({ name: 'ResourceDetail', params: { id: String(record.parent_id) } })">
                    {{ resourceNameMap[record.parent_id] || `#${record.parent_id}` }}
                  </a-link>
                </template>
                <template #actions="{ record }">
                  <a-popconfirm content="确定移除该从属关系？" @ok="handleRemoveBelongsTo(record.id)">
                    <a-button type="text" size="mini" status="danger"><template #icon><icon-delete /></template></a-button>
                  </a-popconfirm>
                </template>
              </a-table>
            </a-card>
          </a-col>
          <a-col :span="12">
            <a-card :bordered="false" title="下级 (Children)" size="small">
              <a-table :data="children" :columns="childColumns" :pagination="false" :loading="childrenLoading" size="small" row-key="id">
                <template #child_name="{ record }">
                  <a-link @click="$router.push({ name: 'ResourceDetail', params: { id: String(record.child_id) } })">
                    {{ resourceNameMap[record.child_id] || `#${record.child_id}` }}
                  </a-link>
                </template>
                <template #actions="{ record }">
                  <a-popconfirm content="确定移除该从属关系？" @ok="handleRemoveBelongsTo(record.id)">
                    <a-button type="text" size="mini" status="danger"><template #icon><icon-delete /></template></a-button>
                  </a-popconfirm>
                </template>
              </a-table>
            </a-card>
          </a-col>
        </a-row>
      </div>

      <!-- 关联关系 -->
      <div class="relation-section">
        <div class="section-header">
          <h4>关联关系 (Relates-To)</h4>
          <a-button type="primary" size="small" @click="showRelatesToModal = true">
            <template #icon><icon-plus /></template>添加关联
          </a-button>
        </div>
        <a-table :data="allRelations" :columns="relatesColumns" :pagination="false" :loading="relationsLoading" size="small" row-key="id">
          <template #direction="{ record }">
            <a-tag :color="record.source_id === resourceId ? 'blue' : 'green'" size="small">
              {{ record.source_id === resourceId ? '→ 出向' : '← 入向' }}
            </a-tag>
          </template>
          <template #peer_name="{ record }">
            <a-link @click="$router.push({ name: 'ResourceDetail', params: { id: String(record.source_id === resourceId ? record.target_id : record.source_id) } })">
              {{ resourceNameMap[record.source_id === resourceId ? record.target_id : record.source_id] || `#${record.source_id === resourceId ? record.target_id : record.source_id}` }}
            </a-link>
          </template>
          <template #actions="{ record }">
            <a-popconfirm content="确定移除该关联关系？" @ok="handleRemoveRelatesTo(record.id)">
              <a-button type="text" size="mini" status="danger"><template #icon><icon-delete /></template></a-button>
            </a-popconfirm>
          </template>
        </a-table>
      </div>
    </div>

    <!-- 添加从属弹窗 -->
    <a-modal v-model:visible="showBelongsToModal" title="添加从属关系" :width="480" :ok-loading="belongsToLoading" @ok="handleAddBelongsTo">
      <a-form :model="belongsToForm" layout="vertical">
        <a-form-item label="关系方向">
          <a-radio-group v-model="belongsToForm.direction">
            <a-radio value="parent">当前资源是子级，添加父级</a-radio>
            <a-radio value="child">当前资源是父级，添加子级</a-radio>
          </a-radio-group>
        </a-form-item>
        <a-form-item label="目标资源 ID">
          <a-input-number v-model="belongsToForm.targetId" placeholder="请输入资源 ID" style="width: 100%" />
        </a-form-item>
        <a-form-item label="描述">
          <a-input v-model="belongsToForm.description" placeholder="可选，如：集群归属、调度于" />
        </a-form-item>
      </a-form>
    </a-modal>

    <!-- 添加关联弹窗 -->
    <a-modal v-model:visible="showRelatesToModal" title="添加关联关系" :width="480" :ok-loading="relatesToLoading" @ok="handleAddRelatesTo">
      <a-form :model="relatesToForm" layout="vertical">
        <a-form-item label="目标资源 ID">
          <a-input-number v-model="relatesToForm.targetId" placeholder="请输入资源 ID" style="width: 100%" />
        </a-form-item>
        <a-form-item label="描述">
          <a-input v-model="relatesToForm.description" placeholder="可选，如：selector 匹配、承载于" />
        </a-form-item>
      </a-form>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, onUnmounted, watch, nextTick } from 'vue'
import { Message } from '@arco-design/web-vue'
import { IconPlus, IconDelete, IconRefresh, IconZoomIn, IconZoomOut, IconFullscreen } from '@arco-design/web-vue/es/icon'
import { BaseNode, ExtensionCategory, Graph, register } from '@antv/g6'
import type { DisplayObject, Group } from '@antv/g'
import type { BaseNodeStyleProps, EdgeData, ElementDatum, GraphData, IElementEvent, NodeData, PluginOptions } from '@antv/g6'
import {
  getChildren, getParents, addBelongsTo, removeBelongsTo,
  getRelationsFrom, getRelationsTo, addRelatesTo, removeRelatesTo,
  getResourceTopology,
} from '../../../api/relationship'
import type { IBelongsToRelation, IRelatesToRelation, ITopologyData, ITopologyEdge, ITopologyNode } from '../../../api/relationship'
import { getResourceDetail } from '../../../api/cmdb'
import { iconUriFor } from '../../../assets/brand-icons'
import { hexToRgba } from '../../../utils/chart'

const props = defineProps<{ resourceId: number }>()

// ========== BlueKing 式卡片节点（自定义 G6 元素） ==========
const CARD_W = 240
const CARD_H = 56
const ICON_BLOCK = 34

type CardAttributes = Required<BaseNodeStyleProps> & {
  color: string
  isCenter: boolean
  name: string
  modelName: string
  statusColor: string
  abbr: string
  // 品牌图标 data URI（阿里云/谷歌云/AWS/K8S 等）；无匹配时为 null 走字母兜底
  iconUri: string | null
}

// 模型缩写：下划线分段取首字母（aliyun_ecs → AE；k8s_node → KN）
function modelAbbr(code: string | null): string {
  if (!code) return 'R'
  const parts = code.split(/[^a-zA-Z0-9]+/).filter(Boolean)
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase()
  return code.slice(0, 2).toUpperCase()
}

function truncName(name: string, max = 12): string {
  return name.length > max ? `${name.slice(0, max)}…` : name
}

// 资源状态圆点 / 文案
const STATUS_DOT: Record<string, string> = {
  running: '#00b42a', ready: '#00b42a', succeeded: '#00b42a',
  stopped: '#f53f3f', failed: '#f53f3f', not_ready: '#f53f3f',
  pending: '#ff7d00', maintenance: '#ff7d00',
}
const STATUS_TEXT: Record<string, string> = {
  running: '运行中', ready: '就绪', not_ready: '未就绪', stopped: '已停止',
  pending: '启动中', failed: '异常', succeeded: '已完成', maintenance: '维护中', unknown: '未知',
}
function statusDotColor(status: string | null | undefined): string {
  return (status && STATUS_DOT[status]) || '#c9cdd4'
}
function statusLabel(status: string | null | undefined): string {
  return status ? (STATUS_TEXT[status] || status) : '未知'
}

// 模型分类色板（按首次出现顺序取色，同模型同色；与图表主题色系一致）
const TOPO_PALETTE = ['#1677ff', '#13c2c2', '#722ed1', '#52c41a', '#fa8c16', '#eb2f96', '#2f54eb', '#14c9c9', '#f6bd16', '#86909c']
const categoryColors = new Map<string, string>()
function colorOfCategory(category: string): string {
  let color = categoryColors.get(category)
  if (!color) {
    color = TOPO_PALETTE[categoryColors.size % TOPO_PALETTE.length]
    categoryColors.set(category, color)
  }
  return color
}

class CardNode extends BaseNode {
  static type = 'card-node'

  protected drawKeyShape(attributes: CardAttributes, container: Group): DisplayObject | undefined {
    const { color, isCenter, name, modelName, statusColor: dotColor, abbr, iconUri } = attributes
    const textX = -CARD_W / 2 + 58
    const key = this.upsert('key', 'rect', {
      x: -CARD_W / 2,
      y: -CARD_H / 2,
      width: CARD_W,
      height: CARD_H,
      fill: isCenter ? '#f2f7ff' : '#ffffff',
      stroke: isCenter ? '#1677ff' : '#e5e8ef',
      lineWidth: isCenter ? 2 : 1,
      radius: 10,
      shadowColor: isCenter ? 'rgba(22, 119, 255, 0.18)' : 'rgba(15, 23, 42, 0.08)',
      shadowBlur: isCenter ? 16 : 6,
      shadowOffsetY: 2,
    }, container)
    // 左侧类型色条：与侧栏 / 图例的模型色一致
    this.upsert('accent', 'rect', {
      x: -CARD_W / 2 + 1,
      y: -CARD_H / 2 + 10,
      width: 3,
      height: CARD_H - 20,
      fill: isCenter ? '#1677ff' : color,
      radius: 2,
    }, container)
    // 图标块：有品牌图标画 SVG，否则缩写字母兜底
    this.upsert('icon-block', 'rect', {
      x: -CARD_W / 2 + 14,
      y: -ICON_BLOCK / 2,
      width: ICON_BLOCK,
      height: ICON_BLOCK,
      fill: hexToRgba(color, isCenter ? 0.16 : 0.1),
      radius: 8,
    }, container)
    if (iconUri) {
      this.upsert('icon-img', 'image', {
        x: -CARD_W / 2 + 14 + (ICON_BLOCK - 22) / 2,
        y: -11,
        width: 22,
        height: 22,
        src: iconUri,
      }, container)
    } else {
      this.upsert('icon-abbr', 'text', {
        text: abbr,
        x: -CARD_W / 2 + 14 + ICON_BLOCK / 2,
        y: 0,
        fontSize: 13,
        fontWeight: 700,
        fill: isCenter ? '#1677ff' : color,
        textAlign: 'center',
        textBaseline: 'middle',
      }, container)
    }
    // 名称（粗）+ 模型名称（灰）
    this.upsert('name-text', 'text', {
      text: truncName(name, 11),
      x: textX,
      y: -8,
      fontSize: 13,
      fontWeight: 600,
      fill: isCenter ? '#0958d9' : '#1d2129',
      textAlign: 'start',
      textBaseline: 'middle',
    }, container)
    this.upsert('type-text', 'text', {
      text: truncName(modelName || '资源', 13),
      x: textX,
      y: 11,
      fontSize: 11,
      fill: '#86909c',
      textAlign: 'start',
      textBaseline: 'middle',
    }, container)
    // 右上角状态圆点（白圈衬底 + 状态色）
    this.upsert('status-ring', 'circle', {
      cx: CARD_W / 2 - 14,
      cy: -CARD_H / 2 + 15,
      r: 5,
      fill: '#ffffff',
    }, container)
    this.upsert('status-dot', 'circle', {
      cx: CARD_W / 2 - 14,
      cy: -CARD_H / 2 + 15,
      r: 3.2,
      fill: dotColor,
    }, container)
    return key
  }
}

register(ExtensionCategory.NODE, 'card-node', CardNode)

// ========== 视图切换 ==========
const viewMode = ref<'graph' | 'list'>('graph')

// ========== 拓扑图（G6） ==========
const graphRef = ref<HTMLElement>()
let graphInstance: Graph | null = null
const topoLoading = ref(false)
const topoData = ref<ITopologyData | null>(null)
const depth = ref(2)
const hasTopoNodes = computed(() => (topoData.value?.nodes?.length ?? 0) > 0)

function modelCategory(n: ITopologyNode): string {
  return n.model_name || n.model_code || '未知模型'
}

function edgeLabel(e: ITopologyEdge): string {
  return e.description || (e.kind ? e.kind : e.relation_type === 'belongs_to' ? '从属' : '关联')
}

const EDGE_META = {
  belongs_to: { stroke: '#8aaef5', label: '从属' },
  relates_to: { stroke: '#7fcfa8', label: '关联' },
} as const

// 拓扑数据 → G6 图数据；取色走全局 colorOfCategory，保证节点 / 侧栏同模型同色
function toGraphData(topo: ITopologyData): GraphData {
  return {
    nodes: topo.nodes.map((n) => ({
      id: String(n.id),
      data: { info: n, category: modelCategory(n), color: colorOfCategory(modelCategory(n)) },
    })),
    edges: topo.edges.map((e) => {
      // 层次布局方向归一：belongs_to 反转为父→子（宿主在左、被托管在右）；relates_to 入向反转为中心→对端
      let source = e.source_id
      let target = e.target_id
      if (e.relation_type === 'belongs_to') {
        source = e.target_id
        target = e.source_id
      } else if (e.target_id === topo.center_id) {
        source = e.target_id
        target = e.source_id
      }
      return {
        id: `${e.relation_type}-${e.id}`,
        source: String(source),
        target: String(target),
        data: { info: e, label: edgeLabel(e) },
      }
    }),
  }
}

// 中心资源直接关系的语义聚合（BlueKing 式侧栏：属于 → Node 1 / 组成 → Pod 3）
const centerRelationGroups = computed(() => {
  const topo = topoData.value
  if (!topo) return []
  const nodeById = new Map(topo.nodes.map(n => [n.id, n]))
  const acc = new Map<string, { label: string; modelName: string; count: number }>()
  for (const e of topo.edges) {
    if (e.source_id !== topo.center_id && e.target_id !== topo.center_id) continue
    const label = e.relation_type === 'belongs_to'
      ? (e.source_id === topo.center_id ? '属于' : '组成')
      : (e.description || e.kind || '关联')
    const peerId = e.source_id === topo.center_id ? e.target_id : e.source_id
    const peer = nodeById.get(peerId)
    const modelName = peer ? modelCategory(peer) : '未知模型'
    const key = `${label}::${modelName}`
    const hit = acc.get(key)
    if (hit) hit.count += 1
    else acc.set(key, { label, modelName, count: 1 })
  }
  const grouped = new Map<string, { modelName: string; count: number }[]>()
  for (const { label, modelName, count } of acc.values()) {
    const list = grouped.get(label) ?? []
    list.push({ modelName, count })
    grouped.set(label, list)
  }
  return [...grouped.entries()]
    .map(([label, items]) => ({
      label,
      items: items
        .sort((a, b) => b.count - a.count)
        .map((it) => ({ ...it, color: colorOfCategory(it.modelName) })),
    }))
    .sort((a, b) => a.label.localeCompare(b.label))
})

function escapeHtmlText(raw: string): string {
  return raw.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function tooltipRow(label: string, value: string): string {
  return '<div style="display:flex;gap:12px;margin-top:4px;font-size:12px;line-height:18px">' +
    `<span style="color:#86909c;flex-shrink:0">${label}</span>` +
    `<span style="color:#1d2129">${value}</span></div>`
}

function nodeTooltip(n: ITopologyNode): string {
  return [
    `<div style="font-size:13px;font-weight:600;color:#1d2129;line-height:20px">${escapeHtmlText(n.name)}</div>`,
    tooltipRow('模型', escapeHtmlText(n.model_name || n.model_code || '-')),
    tooltipRow('状态', escapeHtmlText(statusLabel(n.status))),
    tooltipRow('厂商', escapeHtmlText(n.provider || '-')),
    tooltipRow('地域', escapeHtmlText(n.region || '-')),
  ].join('')
}

function edgeTooltip(e: ITopologyEdge): string {
  const typeText = e.relation_type === 'belongs_to' ? '从属关系' : '关联关系'
  return `<div style="font-size:13px;font-weight:600;color:#1d2129;line-height:20px">${typeText}</div>` +
    tooltipRow('说明', escapeHtmlText(e.description || e.kind || '-'))
}

async function renderGraph() {
  if (!graphRef.value || !topoData.value || !topoData.value.nodes.length) return
  const plugins: PluginOptions = [{
    type: 'tooltip',
    key: 'topo-tooltip',
    getContent: async (event: IElementEvent, items: ElementDatum[]) => {
      const datum = items[0]
      if (!datum?.data) return ''
      const { info } = datum.data as { info: ITopologyNode | ITopologyEdge }
      return event.targetType === 'node' ? nodeTooltip(info as ITopologyNode) : edgeTooltip(info as ITopologyEdge)
    },
  }]

  if (!graphInstance) {
    graphInstance = new Graph({
      container: graphRef.value,
      autoResize: true,
      padding: 32,
      data: toGraphData(topoData.value),
      node: {
        type: 'card-node',
        style: (d: NodeData) => {
          const { info, color } = d.data as { info: ITopologyNode; color: string }
          return {
            // dagre 布局与碰撞检测的节点尺寸
            size: [CARD_W, CARD_H],
            color,
            isCenter: info.is_center,
            name: info.name,
            modelName: modelCategory(info),
            statusColor: statusDotColor(info.status),
            abbr: modelAbbr(info.model_code),
            iconUri: iconUriFor(info),
            // 内置 icon/label/badge 全部关闭，视觉由 card-node 自绘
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
        type: 'cubic-horizontal',
        style: (d: EdgeData) => {
          const { info, label } = d.data as { info: ITopologyEdge; label: string }
          const meta = EDGE_META[info.relation_type]
          return {
            stroke: meta.stroke,
            lineWidth: 1.4,
            endArrow: true,
            endArrowSize: 7,
            endArrowFill: meta.stroke,
            labelText: label,
            labelFontSize: 10,
            labelFill: '#86909c',
            labelBackground: true,
            labelBackgroundFill: 'rgba(255, 255, 255, 0.92)',
            labelBackgroundRadius: 4,
            labelPadding: [2, 6],
          }
        },
        state: {
          active: { lineWidth: 2.4 },
          dim: { strokeOpacity: 0.2, labelFillOpacity: 0.2 },
        },
      },
      // BlueKing 式层次布局：宿主在左、子级与关联在右（边方向已在 toGraphData 归一）
      layout: {
        type: 'antv-dagre',
        rankdir: 'LR',
        nodesep: 18,
        ranksep: 88,
        // 关闭布局动画：避免 render 尚未稳定时 fitView 量到中间态坐标导致整图缩得过小
        animation: false,
      },
      behaviors: [
        'drag-canvas',
        'zoom-canvas',
        'drag-element',
        { type: 'hover-activate', degree: 1, direction: 'both', inactiveState: 'dim' },
      ],
      plugins,
    })
    graphInstance.on('node:dblclick', (event: IElementEvent) => {
      const id = Number((event.target as { id?: string | number }).id)
      if (!Number.isNaN(id)) expandNode(id)
    })
  } else {
    graphInstance.setData(toGraphData(topoData.value))
    graphInstance.setPlugins(plugins)
  }
  await graphInstance.render()
  // 初始视口：优先整图适配；若整图缩得过小，则保底 0.85 倍保证卡片文字可读，超出部分拖拽查看
  await graphInstance.fitView()
  if (graphInstance.getZoom() < 0.85) {
    await graphInstance.zoomTo(0.85)
    await graphInstance.fitCenter()
  }
}

async function fetchTopology() {
  topoLoading.value = true
  try {
    const res = await getResourceTopology(props.resourceId, depth.value)
    topoData.value = res.data
    await nextTick()
    await renderGraph()
  } catch { /* 拦截器已提示 */ } finally { topoLoading.value = false }
}

// 双击节点：拉取该节点一度子图并合并进当前图
async function expandNode(nodeId: number) {
  try {
    const res = await getResourceTopology(nodeId, 1)
    const cur = topoData.value
    if (!cur) return
    const nodeIds = new Set(cur.nodes.map(n => n.id))
    const edgeIds = new Set(cur.edges.map(e => e.id))
    topoData.value = {
      ...cur,
      nodes: [...cur.nodes, ...res.data.nodes.filter(n => !nodeIds.has(n.id)).map(n => ({ ...n, is_center: false }))],
      edges: [...cur.edges, ...res.data.edges.filter(e => !edgeIds.has(e.id))],
    }
    await renderGraph()
  } catch { /* ignore */ }
}

async function zoomIn() { await graphInstance?.zoomBy(1.2) }
async function zoomOut() { await graphInstance?.zoomBy(1 / 1.2) }
async function fitGraph() { await graphInstance?.fitView() }

watch(viewMode, (mode) => {
  if (mode === 'graph') nextTick(() => graphInstance?.resize())
})

// ========== 资源名称反查（列表视图用） ==========
const resourceNameMap = ref<Record<number, string>>({})

async function resolveResourceNames(ids: number[]) {
  const missing = [...new Set(ids)].filter((id) => resourceNameMap.value[id] === undefined)
  await Promise.all(
    missing.map(async (id) => {
      try {
        const res = await getResourceDetail(id)
        resourceNameMap.value[id] = res.data.name
      } catch {
        // 资源不存在或无权限，展示 #id 兜底
      }
    }),
  )
}

// ========== 从属关系 ==========
const parents = ref<IBelongsToRelation[]>([])
const children = ref<IBelongsToRelation[]>([])
const parentsLoading = ref(false)
const childrenLoading = ref(false)

const parentColumns = [
  { title: '资源名称', slotName: 'parent_name' },
  { title: '描述', dataIndex: 'description', width: 140 },
  { title: '操作', slotName: 'actions', width: 60 },
]
const childColumns = [
  { title: '资源名称', slotName: 'child_name' },
  { title: '描述', dataIndex: 'description', width: 140 },
  { title: '操作', slotName: 'actions', width: 60 },
]

async function fetchParents() {
  parentsLoading.value = true
  try {
    const res = await getParents(props.resourceId)
    parents.value = res.data
    resolveResourceNames(res.data.map((r) => r.parent_id))
  } catch { /* ignore */ } finally { parentsLoading.value = false }
}

async function fetchChildren() {
  childrenLoading.value = true
  try {
    const res = await getChildren(props.resourceId)
    children.value = res.data
    resolveResourceNames(res.data.map((r) => r.child_id))
  } catch { /* ignore */ } finally { childrenLoading.value = false }
}

// 添加从属
const showBelongsToModal = ref(false)
const belongsToLoading = ref(false)
const belongsToForm = reactive({ direction: 'parent' as 'parent' | 'child', targetId: undefined as number | undefined, description: '' })

async function handleAddBelongsTo() {
  if (!belongsToForm.targetId) { Message.warning('请填写目标资源 ID'); return }
  belongsToLoading.value = true
  try {
    if (belongsToForm.direction === 'parent') {
      await addBelongsTo({ child_id: props.resourceId, parent_id: belongsToForm.targetId, description: belongsToForm.description || null })
    } else {
      await addBelongsTo({ child_id: belongsToForm.targetId, parent_id: props.resourceId, description: belongsToForm.description || null })
    }
    Message.success('添加成功')
    showBelongsToModal.value = false
    fetchParents()
    fetchChildren()
    fetchTopology()
  } catch { Message.error('添加失败') } finally { belongsToLoading.value = false }
}

async function handleRemoveBelongsTo(relationId: number) {
  try { await removeBelongsTo(relationId); Message.success('移除成功'); fetchParents(); fetchChildren(); fetchTopology() } catch { Message.error('移除失败') }
}

// ========== 关联关系 ==========
const relationsFrom = ref<IRelatesToRelation[]>([])
const relationsTo = ref<IRelatesToRelation[]>([])
const relationsLoading = ref(false)

const allRelations = computed(() => [...relationsFrom.value, ...relationsTo.value])

const relatesColumns = [
  { title: '方向', slotName: 'direction', width: 90 },
  { title: '关联资源', slotName: 'peer_name' },
  { title: '描述', dataIndex: 'description', width: 140 },
  { title: '操作', slotName: 'actions', width: 60 },
]

async function fetchRelations() {
  relationsLoading.value = true
  try {
    const [fromRes, toRes] = await Promise.all([
      getRelationsFrom(props.resourceId),
      getRelationsTo(props.resourceId),
    ])
    relationsFrom.value = fromRes.data
    relationsTo.value = toRes.data
    const peerIds = [
      ...fromRes.data.map((r) => r.target_id),
      ...toRes.data.map((r) => r.source_id),
    ]
    resolveResourceNames(peerIds)
  } catch { /* ignore */ } finally { relationsLoading.value = false }
}

// 添加关联
const showRelatesToModal = ref(false)
const relatesToLoading = ref(false)
const relatesToForm = reactive({ targetId: undefined as number | undefined, description: '' })

async function handleAddRelatesTo() {
  if (!relatesToForm.targetId) { Message.warning('请填写目标资源 ID'); return }
  relatesToLoading.value = true
  try {
    await addRelatesTo({ source_id: props.resourceId, target_id: relatesToForm.targetId, description: relatesToForm.description || null })
    Message.success('添加成功')
    showRelatesToModal.value = false
    fetchRelations()
    fetchTopology()
  } catch { Message.error('添加失败') } finally { relatesToLoading.value = false }
}

async function handleRemoveRelatesTo(relationId: number) {
  try { await removeRelatesTo(relationId); Message.success('移除成功'); fetchRelations(); fetchTopology() } catch { Message.error('移除失败') }
}

onMounted(() => {
  fetchTopology()
  fetchParents()
  fetchChildren()
  fetchRelations()
})

// 父页路由参数变化（点击关联资源跳转，组件复用）：重置名称缓存并重拉
watch(() => props.resourceId, () => {
  resourceNameMap.value = {}
  categoryColors.clear()
  fetchTopology()
  fetchParents()
  fetchChildren()
  fetchRelations()
})

onUnmounted(() => {
  graphInstance?.destroy()
  graphInstance = null
})
</script>

<style scoped lang="scss">
@use '../../../assets/styles/variables' as *;

.relation-view { display: flex; flex-direction: column; gap: $spacing-md; }

.view-switch { display: flex; justify-content: space-between; align-items: center; gap: $spacing-sm; flex-wrap: wrap; }

.topo-body { display: flex; gap: $spacing-md; align-items: stretch; }

.topo-sidebar {
  width: 220px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  background: $bg-card;
  border: 1px solid $border-color-light;
  border-radius: $radius-md;
  padding: $spacing-md;
}

.side-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: $spacing-sm;
  padding-bottom: $spacing-sm;
  border-bottom: 1px solid $border-color-light;

  .side-title { font-size: $font-size-sm; font-weight: 600; color: $text-primary; }
  .side-count { font-size: $font-size-xs; color: $text-hint; }
}

.rel-group { margin-bottom: $spacing-sm; }
.rel-group-label {
  margin-bottom: 4px;
  font-size: $font-size-xs;
  font-weight: 600;
  color: $text-hint;
  letter-spacing: 0.4px;
}
.rel-group-item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 8px;
  border-radius: $radius-sm;
  font-size: $font-size-xs;
  color: $text-body;
  transition: background $transition-fast;

  &:hover { background: rgba(22, 119, 255, 0.05); }
}
.rel-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; }
.rel-model { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rel-count {
  flex-shrink: 0;
  min-width: 20px;
  padding: 0 6px;
  text-align: center;
  font-size: 11px;
  font-weight: 600;
  color: $color-primary;
  background: rgba(22, 119, 255, 0.08);
  border-radius: 8px;
}

.side-empty {
  padding: $spacing-md 0;

  p { margin: 0 0 4px; font-size: $font-size-xs; color: $text-body; }
  span { font-size: $font-size-xs; color: $text-hint; line-height: 1.5; }
}

.edge-legend {
  margin-top: auto;
  padding-top: $spacing-sm;
  border-top: 1px dashed $border-color-light;
}
.edge-legend-title { margin-bottom: 6px; font-size: $font-size-xs; font-weight: 600; color: $text-hint; }
.edge-legend-item {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: $font-size-xs;
  color: $text-body;

  & + .edge-legend-item { margin-top: 4px; }
}
.edge-swatch {
  display: inline-block;
  width: 20px;
  border-top: 2px solid;
  flex-shrink: 0;

  &.belongs { border-color: #8aaef5; }
  &.relates { border-color: #7fcfa8; }
}

.topo-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
}

.graph-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-sm;
  flex-wrap: wrap;
}
.toolbar-left { display: flex; align-items: center; gap: $spacing-sm; }
.toolbar-label { font-size: $font-size-xs; color: $text-hint; }

.canvas-shell { position: relative; }

.topo-chart {
  width: 100%;
  height: 560px;
  background-color: #fbfcff;
  background-image: radial-gradient(#e2e8f6 1px, transparent 1px);
  background-size: 20px 20px;
  border: 1px solid $border-color-light;
  border-radius: $radius-md;
  overflow: hidden;
}

.canvas-empty {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #fbfcff;
  border: 1px solid $border-color-light;
  border-radius: $radius-md;
}

.graph-tip { margin: 0; font-size: $font-size-xs; color: $text-hint; line-height: 1.6; }

.relation-section { display: flex; flex-direction: column; gap: $spacing-sm; }
.section-header { display: flex; justify-content: space-between; align-items: center; h4 { margin: 0; font-size: $font-size-base; color: $text-primary; } }
</style>
