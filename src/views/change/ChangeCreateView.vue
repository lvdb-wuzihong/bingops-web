<template>
  <div class="change-create">
    <!-- 顶部操作条：sticky 常驻 -->
    <div class="edit-bar">
      <a-button @click="goBack">
        <template #icon><icon-left /></template>返回变更列表
      </a-button>
      <div class="edit-bar-title">新建变更</div>
      <a-space>
        <a-button @click="goBack">取消</a-button>
        <a-button type="primary" :loading="saving" @click="handleSubmit">提交变更</a-button>
      </a-space>
    </div>

    <a-row :gutter="16">
      <!-- 左：表单主体 -->
      <a-col :xs="24" :lg="17">
        <a-card title="基本信息" :bordered="false" class="form-card">
          <a-form :model="form" layout="vertical">
            <a-form-item
              label="主应用"
              tooltip="本次发布的主业务应用。选择后自动从 CMDB 读取当前部署版本作为基线版本，并带出依赖应用建议（待确认）"
            >
              <a-select
                v-model="form.primary_business_app_id"
                placeholder="选择主业务应用（自动带出当前部署版本）"
                allow-clear
                show-search
                :filter-option="filterAppOption"
                :loading="versionLoading"
                @change="onPrimaryAppChange"
              >
                <a-option v-for="a in appOptions" :key="a.id" :value="a.id">
                  {{ a.name }}（{{ a.app_code }}）
                </a-option>
              </a-select>
              <template #extra>
                <span v-if="!form.primary_business_app_id" class="tip-line">
                  选择主应用后自动读取 CMDB 当前部署版本作为基线，并带出 CMDB 依赖建议
                </span>
                <span v-else-if="versionLoading" class="tip-line">正在读取 CMDB 当前部署版本…</span>
                <template v-else-if="versionInfo">
                  <span v-if="versionInfo.resolved && versionInfo.current_version" class="tip-line">
                    当前部署版本：<span class="version-tag">{{ versionInfo.current_version }}</span>
                    （来源 CMDB k8s_workload，已自动填入基线版本）
                  </span>
                  <div
                    v-else-if="isMultiEnv && envOptions.length"
                    class="version-env-row"
                  >
                    <span class="tip-line">
                      检测到多个环境版本，已默认填入
                      <span class="version-tag">{{ selectedEnv }}</span> 环境版本作为基线，可切换：
                    </span>
                    <a-select v-model="selectedEnv" size="mini" class="version-env-select" @change="onEnvChange">
                      <a-option v-for="e in envOptions" :key="e" :value="e">{{ e }}：{{ environmentVersions[e] }}</a-option>
                    </a-select>
                  </div>
                  <span v-else class="tip-line">{{ resolutionHint }}</span>
                </template>
                <span v-else-if="versionError" class="tip-line">读取当前部署版本失败，可手工填写基线版本</span>
              </template>
            </a-form-item>

            <a-row :gutter="16">
              <a-col :span="12">
                <a-form-item label="基线版本（旧 TAG）">
                  <a-input v-model="form.previous_code_ref" placeholder="留空自动读取主应用 CMDB 当前版本" />
                </a-form-item>
              </a-col>
              <a-col :span="12">
                <a-form-item label="目标版本（新 TAG）">
                  <a-input v-model="form.code_ref" placeholder="如 v1.2.3（git tag/commit）" />
                </a-form-item>
              </a-col>
            </a-row>

            <a-form-item label="标题">
              <a-input v-model="form.title" :max-length="256" show-word-limit placeholder="可留空：自动生成「主应用名 发布 目标版本」" />
            </a-form-item>

            <a-row :gutter="16">
              <a-col :span="8">
                <a-form-item field="declared_type" label="声明级别">
                  <a-select v-model="form.declared_type">
                    <a-option v-for="(m, k) in CHANGE_TYPE_MAP" :key="k" :value="k">{{ m.text }}</a-option>
                  </a-select>
                  <template #extra>
                    <span class="tip-line">最终级别由系统在确认时自动分级判定，不允许人工降级</span>
                  </template>
                </a-form-item>
              </a-col>
              <a-col :span="8">
                <a-form-item field="fix_kind" label="变更性质">
                  <a-select v-model="form.fix_kind">
                    <a-option v-for="(text, k) in CHANGE_FIX_KIND_MAP" :key="k" :value="k">{{ text }}</a-option>
                  </a-select>
                </a-form-item>
              </a-col>
              <a-col :span="8">
                <a-form-item field="high_priority" label="高优先级">
                  <a-switch v-model="form.high_priority" />
                  <template #extra>
                    <span class="tip-line">进入配额队列后可申请插队（需审批）</span>
                  </template>
                </a-form-item>
              </a-col>
            </a-row>

            <a-form-item v-if="form.declared_type === 'emergency'" field="emergency_justification" label="紧急变更说明">
              <a-textarea
                v-model="form.emergency_justification"
                placeholder="说明紧急原因与影响（需同时满足：变更性质=缺陷修复 + 受影响范围存在活跃 P1+ 告警，否则系统自动降级为普通）"
                :auto-size="{ minRows: 2, maxRows: 5 }"
              />
            </a-form-item>

            <a-form-item field="description" label="变更描述">
              <a-textarea v-model="form.description" placeholder="背景、变更内容与影响说明（可选）" :auto-size="{ minRows: 2, maxRows: 5 }" />
            </a-form-item>
          </a-form>
        </a-card>

        <!-- 更多选项（折叠，均非必填） -->
        <a-card title="更多选项（可选）" :bordered="false" class="form-card">
          <a-collapse :default-active-key="[]" :bordered="false">
            <a-collapse-item key="scope" header="影响范围与关联信息（其他应用 / 资源 / 仓库 / 链接 / 回滚方案）">
              <a-form :model="form" layout="vertical">
                <a-form-item label="其他受影响业务应用">
                  <a-select
                    v-model="form.business_app_ids"
                    placeholder="除主应用外，勾选其他受影响的 CMDB 业务应用"
                    multiple
                    allow-clear
                    show-search
                    :filter-option="filterAppOption"
                  >
                    <a-option v-for="a in appOptions" :key="a.id" :value="a.id">
                      {{ a.name }}（{{ a.app_code }}）
                    </a-option>
                  </a-select>
                  <template #extra>
                    <span class="tip-line">核心链路应用会提升风险等级；主应用会自动纳入影响范围</span>
                  </template>
                </a-form-item>
                <a-form-item label="受影响资源">
                  <a-select
                    v-model="form.resource_ids"
                    placeholder="搜索并选择受影响的 CMDB 资源（按名称/IP）"
                    multiple
                    allow-clear
                    show-search
                    :filter-option="false"
                    @search="onResourceSearch"
                  >
                    <a-option v-for="r in resourceOptions" :key="r.id" :value="r.id">
                      {{ r.name }}<span v-if="r.provider_id" class="opt-sub">（{{ r.provider_id }}）</span>
                    </a-option>
                  </a-select>
                </a-form-item>
                <a-row :gutter="16">
                  <a-col :span="12">
                    <a-form-item label="仓库地址（repo_url）">
                      <a-input v-model="form.repo_url" placeholder="留空取主应用 CMDB 配置的仓库地址" />
                    </a-form-item>
                  </a-col>
                  <a-col :span="12">
                    <a-form-item label="外部链接（external_url）">
                      <a-input v-model="form.external_url" placeholder="CI pipeline / MR 链接，可选" />
                    </a-form-item>
                  </a-col>
                </a-row>
                <a-form-item label="回滚方案">
                  <a-textarea
                    v-model="form.rollback_cmd"
                    placeholder="可选。应用版本回滚 = 新建变更单重发旧 TAG 走同一 CI/CD 流水线，无需填写回滚命令"
                    :auto-size="{ minRows: 2, maxRows: 4 }"
                    class="mono-input"
                  />
                </a-form-item>
              </a-form>
            </a-collapse-item>

            <a-collapse-item key="policy" header="发布策略（灰度阶梯 / 观察时长）">
              <a-form :model="form" layout="vertical">
                <a-row :gutter="16">
                  <a-col :span="12">
                    <a-form-item label="灰度阶梯（%）">
                      <a-input v-model="form.gray_scale_text" placeholder="逗号分隔且递增、以 100 结尾，如 10,30,100" />
                      <template #extra>
                        <span class="tip-line">留空使用级别默认灰度（标准 10,30,100 / 普通 5,10,30,100）；当前 Jenkins 全量发布不消费灰度阶梯</span>
                      </template>
                    </a-form-item>
                  </a-col>
                  <a-col :span="12">
                    <a-form-item label="每步观察时长（秒）">
                      <a-input-number v-model="form.observe_secs" :min="0" :step="60" hide-button style="width: 100%" />
                      <template #extra>
                        <span class="tip-line">留 0 = 使用门禁默认观察时长（一般 300s，紧急 60s）</span>
                      </template>
                    </a-form-item>
                  </a-col>
                </a-row>
              </a-form>
            </a-collapse-item>

            <a-collapse-item key="files" header="文件变更明细（留空则建单后在详情页「同步文件变更」）">
              <div class="files-hint">
                自动分级依据：全部 config → 标准；包含 code/other 或单文件增删超阈值 → 至少普通；包含 schema → 普通 + 高风险 + 必须审批。建单后可在详情页点击「同步文件变更」从外部 Git Diff 服务拉取或读取 CI 上报结果，无需手填。
              </div>
              <a-table :data="form.files" :columns="fileColumns" :pagination="false" size="small" row-key="key">
                <template #file_path="{ rowIndex }">
                  <a-input v-model="form.files[rowIndex].file_path" placeholder="如 src/app.py" size="small" />
                </template>
                <template #file_kind="{ rowIndex }">
                  <a-select v-model="form.files[rowIndex].file_kind" size="small">
                    <a-option v-for="(m, k) in CHANGE_FILE_KIND_MAP" :key="k" :value="k">{{ m.text }}</a-option>
                  </a-select>
                </template>
                <template #additions="{ rowIndex }">
                  <a-input-number v-model="form.files[rowIndex].additions" :min="0" size="small" hide-button style="width: 100%" />
                </template>
                <template #deletions="{ rowIndex }">
                  <a-input-number v-model="form.files[rowIndex].deletions" :min="0" size="small" hide-button style="width: 100%" />
                </template>
                <template #file_actions="{ rowIndex }">
                  <a-button type="text" size="mini" status="danger" @click="removeFileRow(rowIndex)">
                    <template #icon><icon-delete /></template>
                  </a-button>
                </template>
              </a-table>
              <a-button type="dashed" size="small" long class="add-file-btn" @click="addFileRow">
                <template #icon><icon-plus /></template>添加文件
              </a-button>
            </a-collapse-item>
          </a-collapse>
        </a-card>
      </a-col>

      <!-- 右：规则说明与门禁预检 -->
      <a-col :xs="24" :lg="7">
        <a-card title="门禁预检" :bordered="false" class="form-card">
          <p class="side-hint">
            按当前「声明级别 + 受影响业务应用」预检门禁决策（不落库）：预算充足走标准灰度；预算剩余 20%~50% 走保守灰度；低于 20% 冻结；最近 1 小时内故障暂停。实际门禁在「确认提交」后按自动分级结果执行。
          </p>
          <a-button :loading="previewLoading" long @click="handlePreview">
            <template #icon><icon-safe /></template>执行门禁预检
          </a-button>
          <div v-if="previewResult" class="preview-result">
            <div class="preview-line">
              <span class="preview-label">预检结论</span>
              <a-tag size="small" :color="previewResult.approved ? 'green' : 'red'">
                {{ previewResult.approved ? '可通过' : '不通过' }}
              </a-tag>
              <a-tag size="small" :color="CHANGE_STATUS_MAP[previewResult.target_status]?.color || 'gray'">
                {{ CHANGE_STATUS_MAP[previewResult.target_status]?.text || previewResult.target_status }}
              </a-tag>
            </div>
            <div class="preview-line"><span class="preview-label">原因</span><span>{{ previewResult.reason }}</span></div>
            <div class="preview-line"><span class="preview-label">灰度阶梯</span><span>{{ previewResult.gray_scale.length ? previewResult.gray_scale.join(' → ') + '%' : '-' }}</span></div>
            <div class="preview-line"><span class="preview-label">观察时长</span><span>{{ previewResult.observe_secs }}s</span></div>
            <div class="preview-line"><span class="preview-label">需人工审批</span><span>{{ previewResult.require_approval ? '是' : '否' }}</span></div>
            <div v-if="previewRulesText" class="preview-line"><span class="preview-label">命中规则</span><span>{{ previewRulesText }}</span></div>
            <div v-if="previewWorst" class="preview-line"><span class="preview-label">最差预算剩余</span><span>{{ previewWorst }}</span></div>
          </div>
        </a-card>

        <a-card title="提交后流程" :bordered="false" class="form-card">
          <ol class="flow-list">
            <li>提交后进入「待确认」：系统自动带出主应用当前部署版本，并写入影响对象（含 CMDB 依赖建议，需人工确认）。</li>
            <li>在详情页点击「同步文件变更」拉取 git diff 明细（外部 Git Diff 服务或 CI 上报），核对并确认/拒绝建议影响对象。</li>
            <li>点击「确认提交」：系统重新自动分级；平台开启 CI 四阶段验证时进入验证中，否则直接进入门禁裁决（放行 / 待审批 / 冻结）。</li>
            <li>放行后由外部 CI/CD 流水线登记执行并回调终态；应用版本回滚 = 新建变更单重发旧 TAG 走同一流水线。</li>
          </ol>
        </a-card>
      </a-col>
    </a-row>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { Message } from '@arco-design/web-vue'
import { IconPlus, IconDelete, IconLeft, IconSafe } from '@arco-design/web-vue/es/icon'
import * as changeApi from '../../api/change'
import {
  CHANGE_FILE_KIND_MAP,
  CHANGE_FIX_KIND_MAP,
  CHANGE_RULE_MAP,
  CHANGE_STATUS_MAP,
  CHANGE_TYPE_MAP,
} from '../../api/change'
import type {
  IChangeCreate,
  IChangeFileIn,
  IGatePreviewResponse,
  IAppCurrentVersion,
} from '../../api/change'
import { getApps } from '../../api/app'
import type { IBusinessApp } from '../../api/app'
import { getResourceOptions } from '../../api/cmdb'
import type { IResourceOption } from '../../api/cmdb'

const router = useRouter()

interface IFileRow {
  key: string
  file_path: string
  file_kind: 'config' | 'code' | 'schema' | 'other'
  additions: number
  deletions: number
}

let fileRowSeed = 1

const form = reactive<{
  primary_business_app_id: number | undefined
  title: string
  description: string
  declared_type: 'standard' | 'normal' | 'emergency'
  fix_kind: 'bugfix' | 'feature' | 'other'
  emergency_justification: string
  rollback_cmd: string
  previous_code_ref: string
  code_ref: string
  external_url: string
  repo_url: string
  gray_scale_text: string
  observe_secs: number
  high_priority: boolean
  business_app_ids: number[]
  resource_ids: number[]
  files: IFileRow[]
}>({
  primary_business_app_id: undefined,
  title: '',
  description: '',
  declared_type: 'normal',
  fix_kind: 'other',
  emergency_justification: '',
  rollback_cmd: '',
  previous_code_ref: '',
  code_ref: '',
  external_url: '',
  repo_url: '',
  gray_scale_text: '',
  observe_secs: 0,
  high_priority: false,
  business_app_ids: [],
  resource_ids: [],
  files: [],
})

const fileColumns = [
  { title: '文件路径', slotName: 'file_path' },
  { title: '文件类型', slotName: 'file_kind', width: 120 },
  { title: '新增行数', slotName: 'additions', width: 110 },
  { title: '删除行数', slotName: 'deletions', width: 110 },
  { title: '操作', slotName: 'file_actions', width: 56 },
]

// ---------- 选项 ----------
const appOptions = ref<IBusinessApp[]>([])
const resourceOptions = ref<IResourceOption[]>([])

function filterAppOption(input: string, option: { value?: unknown }): boolean {
  const app = appOptions.value.find(a => a.id === option.value)
  if (!app) return false
  const kw = input.trim().toLowerCase()
  return app.name.toLowerCase().includes(kw) || app.app_code.toLowerCase().includes(kw)
}

function mergeResourceOptions(list: IResourceOption[]) {
  const merged = [...resourceOptions.value]
  for (const item of list) {
    if (!merged.some(m => m.id === item.id)) merged.push(item)
  }
  resourceOptions.value = merged
}

async function onResourceSearch(keyword: string) {
  try {
    const res = await getResourceOptions({ keyword: keyword || undefined, limit: 50 }, { silentError: true })
    mergeResourceOptions(res.data)
  } catch { /* 搜索失败保留已有选项 */ }
}

// ---------- 主应用当前版本自动带出 ----------
const versionLoading = ref(false)
const versionInfo = ref<IAppCurrentVersion | null>(null)
const versionError = ref(false)
const selectedEnv = ref('')

const environmentVersions = computed<Record<string, string>>(() => versionInfo.value?.environment_versions || {})
const envOptions = computed(() => Object.keys(environmentVersions.value))
// 多环境判定：优先 resolution_reason；同时兼容 environment_versions 已给出多个环境的情况
const isMultiEnv = computed(() =>
  versionInfo.value?.resolution_reason === 'multiple_environments' || envOptions.value.length > 1,
)

// 未能解析时的原因文案（与后端 resolution_reason 对齐）
const resolutionHint = computed(() => {
  const reason = versionInfo.value?.resolution_reason
  if (reason === 'no_image_tag') return '未能从 CMDB 解析当前部署版本（镜像未带 tag），请手工填写基线版本（可留空）'
  if (reason === 'multiple_versions') return '同一环境存在多个版本无法自动区分，请手工填写基线版本（可留空）'
  return '未能从 CMDB 解析当前部署版本，请手工填写基线版本（可留空）'
})

// 环境切换：回填对应环境的部署版本作为基线（用户仍可手工改）
function onEnvChange() {
  const tag = environmentVersions.value[selectedEnv.value]
  if (tag) form.previous_code_ref = tag
}

async function onPrimaryAppChange() {
  versionInfo.value = null
  versionError.value = false
  selectedEnv.value = ''
  form.previous_code_ref = ''
  const appId = form.primary_business_app_id
  if (!appId) return
  versionLoading.value = true
  try {
    const res = await changeApi.getAppCurrentVersion(appId)
    versionInfo.value = res.data
    const envs = res.data.environment_versions || {}
    const envKeys = Object.keys(envs)
    if (res.data.resolved && res.data.current_version) {
      form.previous_code_ref = res.data.current_version
    } else if (
      (res.data.resolution_reason === 'multiple_environments' || envKeys.length > 1)
      && envKeys.length
    ) {
      // 多环境无法自动判定：默认取 prod 版本作为基线（无 prod 时取第一个环境）
      const pick = envKeys.includes('prod') ? 'prod' : envKeys[0]
      selectedEnv.value = pick
      form.previous_code_ref = envs[pick] || ''
    }
  } catch {
    // 读取失败不阻断建单：可手工填写基线版本
    versionError.value = true
  } finally {
    versionLoading.value = false
  }
}

// ---------- 文件行 ----------
function addFileRow() {
  form.files.push({ key: `file-row-${fileRowSeed++}`, file_path: '', file_kind: 'code', additions: 0, deletions: 0 })
}

function removeFileRow(index: number) {
  form.files.splice(index, 1)
}

// ---------- 灰度阶梯解析 ----------
function parseGrayScale(text: string): { ok: boolean; values: number[]; error: string } {
  const trimmed = text.trim()
  if (!trimmed) return { ok: true, values: [], error: '' }
  const parts = trimmed.split(/[,，\s]+/).filter(Boolean)
  const values: number[] = []
  for (const p of parts) {
    const n = Number(p)
    if (!Number.isInteger(n) || n <= 0 || n > 100) {
      return { ok: false, values: [], error: '灰度阶梯须为 1~100 的整数，逗号分隔' }
    }
    values.push(n)
  }
  for (let i = 1; i < values.length; i++) {
    if (values[i] <= values[i - 1]) {
      return { ok: false, values: [], error: '灰度阶梯必须严格递增' }
    }
  }
  if (values[values.length - 1] !== 100) {
    return { ok: false, values: [], error: '灰度阶梯必须以 100 结尾' }
  }
  return { ok: true, values, error: '' }
}

/** 预检/提交用的受影响业务应用：主应用 + 其他应用（去重） */
function allBusinessAppIds(): number[] {
  const ids = [...form.business_app_ids]
  if (form.primary_business_app_id && !ids.includes(form.primary_business_app_id)) {
    ids.unshift(form.primary_business_app_id)
  }
  return ids
}

// ---------- 门禁预检 ----------
const previewLoading = ref(false)
const previewResult = ref<IGatePreviewResponse | null>(null)

const previewRulesText = computed(() => {
  if (!previewResult.value) return ''
  return previewResult.value.rules_triggered.map(r => CHANGE_RULE_MAP[r] || r).join('、')
})

const previewWorst = computed(() => {
  if (!previewResult.value) return ''
  const raw = previewResult.value.budget_snapshot.worst_remaining_ratio
  if (typeof raw !== 'number') return ''
  return `${(raw * 100).toFixed(1)}%`
})

async function handlePreview() {
  previewLoading.value = true
  try {
    const gray = parseGrayScale(form.gray_scale_text)
    const res = await changeApi.previewChangeGate({
      business_app_ids: allBusinessAppIds(),
      determined_type: form.declared_type,
      risk_level: 'low',
      requires_approval: false,
      gray_scale: gray.ok && gray.values.length ? gray.values : null,
      observe_secs: form.observe_secs || null,
    })
    previewResult.value = res.data
  } catch { /* 拦截器已提示 */ } finally {
    previewLoading.value = false
  }
}

// ---------- 提交 ----------
const saving = ref(false)

async function handleSubmit() {
  const title = form.title.trim()
  const codeRef = form.code_ref.trim()
  if (!form.primary_business_app_id && !codeRef && !title) {
    Message.warning('请至少填写主应用、目标版本或标题')
    return
  }
  const gray = parseGrayScale(form.gray_scale_text)
  if (!gray.ok) {
    Message.warning(gray.error)
    return
  }
  const files: IChangeFileIn[] = []
  for (const row of form.files) {
    const path = row.file_path.trim()
    if (!path) {
      if (row.additions || row.deletions) {
        Message.warning('存在未填写文件路径的明细行')
        return
      }
      continue
    }
    files.push({
      file_path: path,
      file_kind: row.file_kind,
      additions: Number(row.additions) || 0,
      deletions: Number(row.deletions) || 0,
    })
  }

  const payload: IChangeCreate = {
    title: title || null,
    description: form.description.trim() || null,
    declared_type: form.declared_type,
    fix_kind: form.fix_kind,
    emergency_justification: form.emergency_justification.trim() || null,
    rollback_cmd: form.rollback_cmd.trim() || null,
    primary_business_app_id: form.primary_business_app_id ?? null,
    previous_code_ref: form.previous_code_ref.trim(),
    code_ref: codeRef,
    external_url: form.external_url.trim(),
    repo_url: form.repo_url.trim() || null,
    gray_scale: gray.values,
    observe_secs: form.observe_secs || 0,
    high_priority: form.high_priority,
    files,
    business_app_ids: form.business_app_ids,
    resource_ids: form.resource_ids,
  }

  saving.value = true
  try {
    const res = await changeApi.createChange(payload)
    Message.success(`变更单 ${res.data.change_no} 已创建，待确认影响范围与文件变更`)
    router.push({ name: 'ChangeDetail', params: { id: String(res.data.id) } })
  } catch { /* 拦截器已提示 */ } finally {
    saving.value = false
  }
}

function goBack() {
  router.push({ name: 'ChangeList' })
}

onMounted(async () => {
  try {
    appOptions.value = (await getApps({ page: 1, page_size: 100 })).data.items
  } catch { /* 下拉选项失败不阻断建单 */ }
  try {
    const res = await getResourceOptions({ limit: 50 }, { silentError: true })
    mergeResourceOptions(res.data)
  } catch { /* 资源选项失败不阻断建单 */ }
})
</script>

<style scoped lang="scss">
@use '../../assets/styles/variables' as *;

.change-create { width: 100%; }

.edit-bar {
  position: sticky;
  top: 0;
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-md;
  padding: $spacing-sm $spacing-md;
  margin-bottom: $spacing-md;
  background: $bg-header;
  border: 1px solid $border-color-light;
  border-radius: $radius-md;
  box-shadow: $shadow-card;
}

.edit-bar-title {
  font-size: $font-size-lg;
  font-weight: 600;
  color: $text-primary;
}

.form-card {
  margin-bottom: $spacing-md;
  background: $bg-card;
  border: 1px solid $border-color-light;
}

.tip-line { font-size: $font-size-xs; color: $text-hint; line-height: 1.5; }
.version-tag {
  font-family: $font-mono;
  font-weight: 600;
  color: $color-primary;
}
.version-env-row {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
  flex-wrap: wrap;
}
.version-env-select { width: 190px; }
.side-hint { margin: 0 0 $spacing-sm; font-size: $font-size-xs; color: $text-hint; line-height: 1.6; }
.opt-sub { color: $text-hint; font-size: $font-size-xs; }

.files-hint {
  margin-bottom: $spacing-sm;
  padding: $spacing-sm;
  font-size: $font-size-xs;
  color: $text-hint;
  line-height: 1.6;
  background: rgba(22, 119, 255, 0.04);
  border: 1px solid $border-color-light;
  border-radius: $radius-sm;
}

.add-file-btn { margin-top: $spacing-sm; }

.mono-input :deep(textarea) { font-family: $font-mono; }

.preview-result {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  margin-top: $spacing-md;
  padding: $spacing-sm;
  background: rgba(22, 119, 255, 0.04);
  border: 1px solid $border-color-light;
  border-radius: $radius-sm;
}

.preview-line {
  display: flex;
  align-items: flex-start;
  gap: $spacing-sm;
  font-size: $font-size-sm;
  color: $text-body;
  line-height: 1.5;
}

.preview-label {
  flex-shrink: 0;
  width: 84px;
  color: $text-hint;
  font-size: $font-size-xs;
  line-height: 22px;
}

.flow-list {
  margin: 0;
  padding-left: 18px;
  font-size: $font-size-xs;
  color: $text-hint;
  line-height: 1.9;
}
</style>
