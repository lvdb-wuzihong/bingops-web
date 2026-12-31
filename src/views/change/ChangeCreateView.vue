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
      <!-- 左：仅填基本信息 -->
      <a-col :xs="24" :lg="17">
        <a-card title="基本信息" :bordered="false" class="form-card">
          <a-form :model="form" layout="vertical">
            <a-form-item
              label="主应用"
              tooltip="本次发布的主业务应用。选择后自动从 CMDB 读取当前部署版本作为基线版本，并带出依赖应用建议（只读证据，供审批人参考）"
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
                  <div v-else-if="isMultiEnv && envOptions.length" class="version-env-row">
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
                    <span class="tip-line">最终级别由系统提交时自动分级判定，不允许人工降级</span>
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

          <a-alert type="info" class="auto-flow-tip">
            新建页只填基本信息：提交后系统自动解析影响对象（含 CMDB 依赖建议）并按已有信息自动分级，直接进入门禁裁决
            （开启 CI 验证时先进入验证中）；文件变更差异与 AI 分析会在详情页异步展示供审批人查看，无需在此填写。
          </a-alert>
        </a-card>
      </a-col>

      <!-- 右：门禁预检与流程说明 -->
      <a-col :xs="24" :lg="7">
        <a-card title="门禁预检" :bordered="false" class="form-card">
          <p class="side-hint">
            按当前「声明级别 + 主应用」预检门禁决策（不落库）：预算充足走标准灰度；预算剩余 20%~50% 走保守灰度；低于 20% 冻结；最近 1 小时内故障暂停。实际门禁将在提交后按自动分级结果自动执行。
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
            <li>提交后系统自动解析影响对象（主应用 + repo_url 匹配 + CMDB 依赖建议）并按已有信息自动分级。</li>
            <li>开启 CI 四阶段验证时进入「验证中」等待回调；默认关闭时直接进入「待门禁裁决」并立即裁决。</li>
            <li>门禁结果：放行 / 待审批（高风险或指定审批人，或签）/ 冻结（预算不足或近期故障暂停）。</li>
            <li>文件差异与 AI 分析在详情页异步展示供审批人参考；放行后由外部 CI/CD 流水线登记执行并回调终态；回滚 = 新建变更单重发旧 TAG。</li>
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
import { IconLeft, IconSafe } from '@arco-design/web-vue/es/icon'
import * as changeApi from '../../api/change'
import {
  CHANGE_FIX_KIND_MAP,
  CHANGE_RULE_MAP,
  CHANGE_STATUS_MAP,
  CHANGE_TYPE_MAP,
} from '../../api/change'
import type {
  IAppCurrentVersion,
  IChangeCreate,
  IGatePreviewResponse,
} from '../../api/change'
import { getApps } from '../../api/app'
import type { IBusinessApp } from '../../api/app'

const router = useRouter()

const form = reactive<{
  primary_business_app_id: number | undefined
  title: string
  description: string
  declared_type: 'standard' | 'normal' | 'emergency'
  fix_kind: 'bugfix' | 'feature' | 'other'
  emergency_justification: string
  previous_code_ref: string
  code_ref: string
  high_priority: boolean
}>({
  primary_business_app_id: undefined,
  title: '',
  description: '',
  declared_type: 'normal',
  fix_kind: 'other',
  emergency_justification: '',
  previous_code_ref: '',
  code_ref: '',
  high_priority: false,
})

// ---------- 应用选项 ----------
const appOptions = ref<IBusinessApp[]>([])

function filterAppOption(input: string, option: { value?: unknown }): boolean {
  const app = appOptions.value.find(a => a.id === option.value)
  if (!app) return false
  const kw = input.trim().toLowerCase()
  return app.name.toLowerCase().includes(kw) || app.app_code.toLowerCase().includes(kw)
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
    const res = await changeApi.previewChangeGate({
      business_app_ids: form.primary_business_app_id ? [form.primary_business_app_id] : [],
      determined_type: form.declared_type,
      risk_level: 'low',
      requires_approval: false,
      gray_scale: null,
      observe_secs: null,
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

  const payload: IChangeCreate = {
    title: title || null,
    description: form.description.trim() || null,
    declared_type: form.declared_type,
    fix_kind: form.fix_kind,
    emergency_justification: form.emergency_justification.trim() || null,
    primary_business_app_id: form.primary_business_app_id ?? null,
    previous_code_ref: form.previous_code_ref.trim(),
    code_ref: codeRef,
    high_priority: form.high_priority,
  }

  saving.value = true
  try {
    const res = await changeApi.createChange(payload)
    Message.success(`变更单 ${res.data.change_no} 已创建，已完成自动分级与门禁裁决`)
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

.auto-flow-tip { margin-top: $spacing-sm; }

.side-hint { margin: 0 0 $spacing-sm; font-size: $font-size-xs; color: $text-hint; line-height: 1.6; }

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
