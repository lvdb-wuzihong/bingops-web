<template>
  <div class="change-approval-list">
    <div class="header-card">
      <div class="header-main">
        <div>
          <div class="panel-title">变更审批中心</div>
          <div class="panel-desc">
            审批任务按业务应用固定审批人（primary 优先、无可用 primary 回退 backup）解析并快照为指定审批人（单级或签）：
            待审列表仅展示分配给当前用户的任务（超管看全部）；可转派给其他用户；禁止自批（创建人/申请人不可审批，超管除外）。
          </div>
        </div>
        <a-space>
          <a-button @click="router.push({ name: 'ChangeApproverList' })">审批人配置</a-button>
          <a-button @click="fetchData">
            <template #icon><icon-refresh /></template>
          </a-button>
        </a-space>
      </div>

      <div class="filter-bar">
        <a-select v-model="filters.status" placeholder="审批状态" allow-clear style="width: 140px" @change="handleSearch">
          <a-option v-for="(m, k) in APPROVAL_STATUS_MAP" :key="k" :value="k">{{ m.text }}</a-option>
        </a-select>
        <a-select v-model="filters.approval_type" placeholder="审批类型" allow-clear style="width: 160px" @change="handleSearch">
          <a-option v-for="(m, k) in APPROVAL_TYPE_MAP" :key="k" :value="k">{{ m.text }}</a-option>
        </a-select>
      </div>
    </div>

    <a-card :bordered="false" class="list-card">
      <PageError v-if="loadError && !approvals.length" description="审批任务加载失败" :loading="loading" @retry="fetchData" />
      <a-table
        v-else
        :data="approvals"
        :loading="loading"
        :columns="columns"
        :pagination="pagination"
        row-key="id"
        @page-change="onPageChange"
        @page-size-change="onPageSizeChange"
      >
        <template #approval_type="{ record }">
          <a-tag size="small" :color="APPROVAL_TYPE_MAP[record.approval_type]?.color || 'gray'">
            {{ APPROVAL_TYPE_MAP[record.approval_type]?.text || record.approval_type }}
          </a-tag>
        </template>
        <template #change="{ record }">
          <a-link class="mono-text" @click="goDetail(record.change_id)">{{ record.change_no || `#${record.change_id}` }}</a-link>
          <div class="row-sub">{{ record.title || '-' }}</div>
        </template>
        <template #change_status="{ record }">
          <a-tag v-if="record.change_status" size="small" :color="CHANGE_STATUS_MAP[record.change_status]?.color || 'gray'">
            {{ CHANGE_STATUS_MAP[record.change_status]?.text || record.change_status }}
          </a-tag>
          <span v-else>-</span>
        </template>
        <template #status="{ record }">
          <a-tag size="small" :color="APPROVAL_STATUS_MAP[record.status]?.color || 'gray'">
            {{ APPROVAL_STATUS_MAP[record.status]?.text || record.status }}
          </a-tag>
        </template>
        <template #assignees="{ record }">
          <span v-if="(record.assignee_ids || []).length" class="assignee-text">{{ approverText(record) }}</span>
          <span v-else class="unassigned-text">未配置（仅超管）</span>
        </template>
        <template #requested_by="{ record }">{{ record.requested_by ? userName(record.requested_by) : '系统' }}</template>
        <template #created_at="{ record }">{{ formatTime(record.created_at) }}</template>
        <template #decided_by="{ record }">{{ record.decided_by ? userName(record.decided_by) : '-' }}</template>
        <template #decided_at="{ record }">{{ formatTime(record.decided_at) }}</template>
        <template #comment="{ record }">{{ record.comment || '-' }}</template>
        <template #actions="{ record }">
          <a-space size="mini">
            <template v-if="record.status === 'pending' && canDecide(record)">
              <a-button type="text" size="small" status="success" @click="openDecide(record, 'approve')">同意</a-button>
              <a-button type="text" size="small" status="danger" @click="openDecide(record, 'reject')">拒绝</a-button>
            </template>
            <a-button v-if="canTransfer(record)" type="text" size="small" @click="openTransfer(record)">转派</a-button>
            <a-button type="text" size="small" @click="goDetail(record.change_id)">查看变更</a-button>
          </a-space>
        </template>
        <template #empty>
          <a-empty description="暂无审批任务" />
        </template>
      </a-table>
    </a-card>

    <!-- 审批决策弹窗 -->
    <a-modal
      v-model:visible="decideVisible"
      :title="decideAction === 'approve' ? '同意审批' : '拒绝审批'"
      :width="560"
      :ok-loading="decideLoading"
      unmount-on-close
      @ok="handleDecide"
      @cancel="decideVisible = false"
    >
      <template v-if="decideTarget">
        <a-alert class="decide-alert" :type="decideAction === 'approve' ? 'info' : 'warning'">
          {{ APPROVAL_TYPE_MAP[decideTarget.approval_type]?.text || decideTarget.approval_type }} ·
          {{ decideTarget.change_no || `#${decideTarget.change_id}` }} {{ decideTarget.title || '' }}
        </a-alert>
        <div v-if="decideDetailLoading" class="ai-loading">正在加载该变更的 AI 分析…</div>
        <div v-else-if="decideAiMessage" class="decide-ai">
          <div class="decide-ai-title">AI 分析（仅供参考，不参与门禁/审批判定）</div>
          <ChangeAnalysisMessage :message="decideAiMessage" class="decide-ai-body" />
        </div>
        <a-form :model="decideTarget || {}" layout="vertical">
          <a-form-item label="审批意见（可选）">
            <a-textarea
              v-model="decideComment"
              :placeholder="decideAction === 'approve' ? '可填写同意说明' : '建议填写拒绝原因'"
              :auto-size="{ minRows: 3, maxRows: 6 }"
              :max-length="2000"
            />
          </a-form-item>
        </a-form>
      </template>
    </a-modal>

    <!-- 转派弹窗 -->
    <a-modal
      v-model:visible="transferVisible"
      title="转派审批"
      :width="480"
      :ok-loading="transferLoading"
      unmount-on-close
      @ok="handleTransfer"
      @cancel="transferVisible = false"
    >
      <template v-if="transferTarget">
        <a-alert class="decide-alert" type="info">
          {{ APPROVAL_TYPE_MAP[transferTarget.approval_type]?.text || transferTarget.approval_type }} ·
          {{ transferTarget.change_no || `#${transferTarget.change_id}` }} {{ transferTarget.title || '' }}
        </a-alert>
        <a-form :model="transferForm" layout="vertical">
          <a-form-item label="新指定审批人（可多选，或签）" required>
            <a-select
              v-model="transferForm.assignee_ids"
              placeholder="选择接收审批的用户"
              multiple
              allow-clear
              show-search
              :filter-option="filterUserOption"
            >
              <a-option v-for="u in userOptions" :key="u.id" :value="u.id" :disabled="!u.is_active">{{ userLabel(u) }}</a-option>
            </a-select>
            <template #extra>
              <span class="tip-line">转派将覆盖当前指定审批人；新审批人须为活跃用户，不能是变更创建人/申请人（超管除外），且不能与当前完全相同</span>
            </template>
          </a-form-item>
          <a-form-item label="转派说明（可选）">
            <a-textarea
              v-model="transferForm.comment"
              placeholder="可填写转派原因"
              :auto-size="{ minRows: 2, maxRows: 4 }"
              :max-length="2000"
            />
          </a-form-item>
        </a-form>
      </template>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { Message } from '@arco-design/web-vue'
import { IconRefresh } from '@arco-design/web-vue/es/icon'
import * as changeApi from '../../api/change'
import {
  APPROVAL_STATUS_MAP,
  APPROVAL_TYPE_MAP,
  CHANGE_STATUS_MAP,
} from '../../api/change'
import type { IChangeApproval, IChangeApprovalQuery } from '../../api/change'
import { getAllUsers } from '../../api/user'
import type { IUser } from '../../types/user'
import { useUserStore } from '../../stores/user'
import { useUserNames } from '../../composables/useUserNames'
import PageError from '../../components/PageError.vue'
import ChangeAnalysisMessage from './components/ChangeAnalysisMessage.vue'

const router = useRouter()
const userStore = useUserStore()
const { userName, ensureUserNames } = useUserNames()

const loading = ref(false)
const loadError = ref(false)
const approvals = ref<IChangeApproval[]>([])

// 默认看待审；选「全部」清空 status
const filters = reactive<{ status?: string; approval_type?: string }>({
  status: 'pending',
  approval_type: undefined,
})

const pagination = reactive({ current: 1, pageSize: 20, total: 0, showTotal: true, showPageSize: true })

const columns = [
  { title: '审批任务', slotName: 'approval_type', width: 140 },
  { title: '变更单', slotName: 'change', ellipsis: true, tooltip: true },
  { title: '变更状态', slotName: 'change_status', width: 104 },
  { title: '审批状态', slotName: 'status', width: 90 },
  { title: '指定审批人', slotName: 'assignees', width: 170 },
  { title: '发起人', slotName: 'requested_by', width: 96 },
  { title: '发起时间', slotName: 'created_at', width: 140 },
  { title: '决策人', slotName: 'decided_by', width: 96 },
  { title: '决策时间', slotName: 'decided_at', width: 140 },
  { title: '审批意见', slotName: 'comment', ellipsis: true, tooltip: true },
  { title: '操作', slotName: 'actions', width: 220, fixed: 'right' as const },
]

// ---------- 审批资格：指定审批人快照或签（超管兜底） ----------
const currentUserId = computed(() => userStore.currentUser?.id)
const isSuperuser = computed(() => !!userStore.currentUser?.is_superuser)

function isAssigned(record: IChangeApproval): boolean {
  return !!currentUserId.value && (record.assignee_ids || []).includes(currentUserId.value)
}

function canDecide(record: IChangeApproval): boolean {
  return isSuperuser.value || isAssigned(record)
}

function canTransfer(record: IChangeApproval): boolean {
  if (record.status !== 'pending') return false
  return isSuperuser.value || userStore.hasPermission('change:manage') || isAssigned(record)
}

function approverText(record: IChangeApproval): string {
  return (record.assignee_ids || []).map(id => userName(id)).join('、')
}

function formatTime(t: string | null): string {
  if (!t) return '-'
  return new Date(t).toLocaleString('zh-CN', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  })
}

function buildQuery(): IChangeApprovalQuery {
  const params: IChangeApprovalQuery = { page: pagination.current, page_size: pagination.pageSize }
  if (filters.status) params.status = filters.status
  if (filters.approval_type) params.approval_type = filters.approval_type
  return params
}

async function fetchData() {
  loading.value = true
  loadError.value = false
  try {
    const res = await changeApi.getChangeApprovals(buildQuery())
    approvals.value = res.data.items
    pagination.total = res.data.pagination.total
    const ids: Array<number | null | undefined> = []
    for (const a of approvals.value) {
      ids.push(a.requested_by, a.decided_by)
      for (const uid of a.assignee_ids || []) ids.push(uid)
    }
    await ensureUserNames(ids)
  } catch {
    loadError.value = true
  } finally {
    loading.value = false
  }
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

function goDetail(changeId: number) {
  router.push({ name: 'ChangeDetail', params: { id: String(changeId) } })
}

// ---------- 用户选项（转派下拉） ----------
const userOptions = ref<IUser[]>([])

function userLabel(u: IUser): string {
  const base = u.display_name ? `${u.display_name}（${u.username}）` : u.username
  return u.is_active ? base : `${base}（已停用）`
}

function filterUserOption(input: string, option: { value?: unknown }): boolean {
  const user = userOptions.value.find(u => u.id === option.value)
  if (!user) return false
  const kw = input.trim().toLowerCase()
  return userLabel(user).toLowerCase().includes(kw) || user.username.toLowerCase().includes(kw)
}

async function fetchUserOptions() {
  try {
    userOptions.value = await getAllUsers()
  } catch { /* 用户下拉失败不阻断列表 */ }
}

// ---------- 审批决策 ----------
const decideVisible = ref(false)
const decideLoading = ref(false)
const decideAction = ref<'approve' | 'reject'>('approve')
const decideTarget = ref<IChangeApproval | null>(null)
const decideComment = ref('')
const decideDetailLoading = ref(false)
const decideAiMessage = ref<string | null>(null)

async function openDecide(record: IChangeApproval, action: 'approve' | 'reject') {
  decideTarget.value = record
  decideAction.value = action
  decideComment.value = ''
  decideAiMessage.value = null
  decideVisible.value = true
  // 加载该变更最新 AI 分析 message（仅作审批参考；失败静默不阻断审批）
  decideDetailLoading.value = true
  try {
    const res = await changeApi.getChangeDetail(record.change_id, { silentError: true })
    if (decideTarget.value?.change_id !== record.change_id) return
    const withMsg = res.data.analyses.find(a => a.message)
    decideAiMessage.value = withMsg?.message || null
  } catch {
    decideAiMessage.value = null
  } finally {
    if (decideTarget.value?.change_id === record.change_id) decideDetailLoading.value = false
  }
}

async function handleDecide() {
  if (!decideTarget.value) return
  decideLoading.value = true
  try {
    const comment = decideComment.value.trim() || null
    if (decideAction.value === 'approve') {
      await changeApi.approveChangeApproval(decideTarget.value.id, comment)
      Message.success('已同意该审批')
    } else {
      await changeApi.rejectChangeApproval(decideTarget.value.id, comment)
      Message.success('已拒绝该审批')
    }
    decideVisible.value = false
    await fetchData()
  } catch { /* 拦截器已提示（含禁止自批/非指定审批人等业务校验） */ } finally {
    decideLoading.value = false
  }
}

// ---------- 转派 ----------
const transferVisible = ref(false)
const transferLoading = ref(false)
const transferTarget = ref<IChangeApproval | null>(null)
const transferForm = reactive<{ assignee_ids: number[]; comment: string }>({ assignee_ids: [], comment: '' })

function openTransfer(record: IChangeApproval) {
  transferTarget.value = record
  transferForm.assignee_ids = [...(record.assignee_ids || [])]
  transferForm.comment = ''
  transferVisible.value = true
}

async function handleTransfer() {
  if (!transferTarget.value) return
  if (!transferForm.assignee_ids.length) {
    Message.warning('请选择新指定审批人')
    return
  }
  transferLoading.value = true
  try {
    await changeApi.transferChangeApproval(transferTarget.value.id, {
      assignee_ids: transferForm.assignee_ids,
      comment: transferForm.comment.trim() || null,
    })
    Message.success('已转派审批')
    transferVisible.value = false
    await fetchData()
  } catch { /* 拦截器已提示（不能转给创建人/申请人、不能与当前相同等） */ } finally {
    transferLoading.value = false
  }
}

onMounted(() => {
  fetchData()
  fetchUserOptions()
})
</script>

<style scoped lang="scss">
@use '../../assets/styles/variables' as *;

.change-approval-list { width: 100%; }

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
.panel-desc { margin-top: $spacing-xs; font-size: $font-size-xs; color: $text-hint; line-height: 1.6; }

.filter-bar { display: flex; flex-wrap: wrap; gap: $spacing-sm; align-items: center; }

.list-card { background: $bg-card; border: 1px solid $border-color-light; }
.mono-text { font-family: $font-mono; font-size: $font-size-sm; }
.row-sub { font-size: $font-size-xs; color: $text-hint; }
.assignee-text { font-size: $font-size-sm; color: $text-body; }
.unassigned-text { font-size: $font-size-xs; color: $color-danger; }
.tip-line { font-size: $font-size-xs; color: $text-hint; line-height: 1.5; }
.decide-alert { margin-bottom: $spacing-sm; }
.ai-loading { margin-bottom: $spacing-sm; font-size: $font-size-xs; color: $text-hint; }
.decide-ai {
  margin-bottom: $spacing-sm;
  padding: $spacing-sm;
  background: rgba(22, 119, 255, 0.04);
  border: 1px solid $border-color-light;
  border-radius: $radius-sm;
}
.decide-ai-title { margin-bottom: 4px; font-size: $font-size-xs; font-weight: 600; color: $text-hint; }
.decide-ai-body { max-height: 220px; overflow: auto; }
</style>
