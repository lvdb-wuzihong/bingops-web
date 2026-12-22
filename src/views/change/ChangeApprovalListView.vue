<template>
  <div class="change-approval-list">
    <div class="header-card">
      <div class="header-main">
        <div>
          <div class="panel-title">变更审批中心</div>
          <div class="panel-desc">
            单级或签：拥有审批任务所需权限码的用户均可同意/拒绝（创建人与申请发起人不可自批，超管除外）。
          </div>
        </div>
        <a-button @click="fetchData">
          <template #icon><icon-refresh /></template>
        </a-button>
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
          <div class="row-sub mono-text">{{ record.required_permission }}</div>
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
      :width="480"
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
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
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
import { useUserStore } from '../../stores/user'
import { useUserNames } from '../../composables/useUserNames'
import PageError from '../../components/PageError.vue'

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
  { title: '审批任务', slotName: 'approval_type', width: 170 },
  { title: '变更单', slotName: 'change', ellipsis: true, tooltip: true },
  { title: '变更状态', slotName: 'change_status', width: 110 },
  { title: '审批状态', slotName: 'status', width: 92 },
  { title: '发起人', slotName: 'requested_by', width: 100 },
  { title: '发起时间', slotName: 'created_at', width: 140 },
  { title: '审批人', slotName: 'decided_by', width: 100 },
  { title: '决策时间', slotName: 'decided_at', width: 140 },
  { title: '审批意见', slotName: 'comment', ellipsis: true, tooltip: true },
  { title: '操作', slotName: 'actions', width: 190, fixed: 'right' as const },
]

function canDecide(record: IChangeApproval): boolean {
  return userStore.hasPermission(record.required_permission)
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
    for (const a of approvals.value) ids.push(a.requested_by, a.decided_by)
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

// ---------- 审批决策 ----------
const decideVisible = ref(false)
const decideLoading = ref(false)
const decideAction = ref<'approve' | 'reject'>('approve')
const decideTarget = ref<IChangeApproval | null>(null)
const decideComment = ref('')

function openDecide(record: IChangeApproval, action: 'approve' | 'reject') {
  decideTarget.value = record
  decideAction.value = action
  decideComment.value = ''
  decideVisible.value = true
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
  } catch { /* 拦截器已提示（含禁止自批等业务校验） */ } finally {
    decideLoading.value = false
  }
}

onMounted(fetchData)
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
.panel-desc { margin-top: $spacing-xs; font-size: $font-size-xs; color: $text-hint; }

.filter-bar { display: flex; flex-wrap: wrap; gap: $spacing-sm; align-items: center; }

.list-card { background: $bg-card; border: 1px solid $border-color-light; }
.mono-text { font-family: $font-mono; font-size: $font-size-sm; }
.row-sub { font-size: $font-size-xs; color: $text-hint; }
.decide-alert { margin-bottom: $spacing-sm; }
</style>
