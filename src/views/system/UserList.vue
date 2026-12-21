<template>
  <div class="user-list">
    <!-- 搜索栏 -->
    <a-card class="filter-card" :bordered="false">
      <div class="filter-bar">
        <a-input-search
          v-model="keyword"
          placeholder="搜索用户名 / 邮箱"
          allow-clear
          style="width: 300px"
          @search="fetchData"
        />
        <a-button type="primary" @click="handleCreate">
          <template #icon><icon-plus /></template>
          新增用户
        </a-button>
      </div>
    </a-card>

    <!-- 表格 -->
    <a-card class="table-card" :bordered="false">
      <PageError v-if="loadError && !tableData.length" description="用户列表加载失败" :loading="loading" @retry="fetchData" />
      <a-table
        v-else
        :data="tableData"
        :columns="columns"
        :loading="loading"
        :pagination="pagination"
        row-key="id"
        @page-change="onPageChange"
        @page-size-change="onPageSizeChange"
      >
        <template #roles="{ record }">
          <a-space wrap>
            <a-tag v-for="code in record.roles" :key="code" size="small" color="arcoblue">
              {{ roleNameMap[code] || code }}
            </a-tag>
            <span v-if="!record.roles?.length" class="text-muted">未分配</span>
          </a-space>
        </template>
        <template #is_active="{ record }">
          <a-badge :status="record.is_active ? 'success' : 'danger'" :text="record.is_active ? '启用' : '禁用'" />
        </template>
        <template #is_superuser="{ record }">
          <a-tag v-if="record.is_superuser" size="small" color="orangered">超级管理员</a-tag>
          <span v-else class="text-muted">普通用户</span>
        </template>
        <template #actions="{ record }">
          <a-space>
            <a-button type="text" size="small" @click="handleEdit(record)">
              <template #icon><icon-edit /></template>
            </a-button>
            <a-button type="text" size="small" @click="handleAssignRoles(record)">
              <template #icon><icon-user-group /></template>
            </a-button>
            <a-popconfirm @ok="handleDelete(record.id)">
              <template #content>
                <span class="delete-confirm">
                  <span class="delete-title">确定删除该用户？</span>
                  <span class="delete-hint">若该用户存在工单等历史记录，删除将失败，请改用「编辑」中的禁用。</span>
                </span>
              </template>
              <a-button type="text" size="small" status="danger">
                <template #icon><icon-delete /></template>
              </a-button>
            </a-popconfirm>
          </a-space>
        </template>
      </a-table>
    </a-card>

    <!-- 新增用户弹窗 -->
    <a-modal
      v-model:visible="createVisible"
      title="新增用户"
      :ok-loading="createLoading"
      @ok="handleCreateSubmit"
    >
      <a-form :model="createForm" :rules="createRules" layout="vertical" ref="createFormRef">
        <a-form-item field="username" label="用户名">
          <a-input v-model="createForm.username" placeholder="请输入用户名" />
        </a-form-item>
        <a-form-item field="email" label="邮箱">
          <a-input v-model="createForm.email" placeholder="请输入邮箱" />
        </a-form-item>
        <a-form-item field="password" label="密码">
          <a-input-password v-model="createForm.password" placeholder="至少6位密码" />
        </a-form-item>
        <a-form-item field="display_name" label="显示名称">
          <a-input v-model="createForm.display_name" placeholder="可选" />
        </a-form-item>
        <a-form-item field="is_superuser" label="超级管理员">
          <a-switch v-model="createForm.is_superuser" />
        </a-form-item>
      </a-form>
    </a-modal>

    <!-- 编辑用户弹窗 -->
    <a-modal
      v-model:visible="editVisible"
      title="编辑用户"
      :ok-loading="editLoading"
      @ok="handleEditSubmit"
    >
      <a-form :model="editForm" layout="vertical">
        <a-form-item field="email" label="邮箱">
          <a-input v-model="editForm.email" placeholder="请输入邮箱" />
        </a-form-item>
        <a-form-item field="display_name" label="显示名称">
          <a-input v-model="editForm.display_name" placeholder="可选" />
        </a-form-item>
        <a-form-item field="is_active" label="状态">
          <a-switch v-model="editForm.is_active" />
        </a-form-item>
        <a-form-item field="is_superuser" label="超级管理员">
          <a-switch v-model="editForm.is_superuser" />
        </a-form-item>
      </a-form>
    </a-modal>

    <!-- 分配角色弹窗 -->
    <a-modal
      v-model:visible="roleVisible"
      title="分配角色"
      :ok-loading="roleLoading"
      @ok="handleRoleSubmit"
    >
      <p class="assign-hint">为 <strong>{{ roleTargetUser?.username }}</strong> 分配角色（全量替换）</p>
      <a-checkbox-group v-model="selectedRoleCodes" direction="vertical">
        <a-checkbox v-for="role in allRoles" :key="role.code" :value="role.code">
          {{ role.name }}
          <span class="role-desc">({{ role.description || role.code }})</span>
        </a-checkbox>
      </a-checkbox-group>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue'
import axios from 'axios'
import { Message } from '@arco-design/web-vue'
import type { IUser } from '../../types/user'
import type { IRole } from '../../types/role'
import { getUserList, createUser, updateUser, deleteUser, assignUserRoles } from '../../api/user'
import { getRoleList } from '../../api/role'
import { IconPlus, IconEdit, IconDelete, IconUserGroup } from '@arco-design/web-vue/es/icon'
import PageError from '../../components/PageError.vue'

const loading = ref(false)
const loadError = ref(false)
const keyword = ref('')
const tableData = ref<IUser[]>([])
const pagination = reactive({ current: 1, pageSize: 20, total: 0, showTotal: true, showPageSize: true })

const columns = [
  { title: '用户名', dataIndex: 'username', width: 130 },
  { title: '邮箱', dataIndex: 'email', width: 200 },
  { title: '显示名', dataIndex: 'display_name', width: 120 },
  { title: '状态', slotName: 'is_active', width: 80 },
  { title: '类型', slotName: 'is_superuser', width: 110 },
  { title: '角色', slotName: 'roles', width: 200 },
  { title: '操作', slotName: 'actions', width: 130, fixed: 'right' as const },
]

async function fetchData() {
  loading.value = true
  loadError.value = false
  try {
    const res = await getUserList({ page: pagination.current, page_size: pagination.pageSize, keyword: keyword.value || undefined })
    tableData.value = res.data.items
    pagination.total = res.data.pagination.total
  } catch { loadError.value = true } finally {
    loading.value = false
  }
}

function onPageChange(page: number) { pagination.current = page; fetchData() }
function onPageSizeChange(size: number) { pagination.pageSize = size; pagination.current = 1; fetchData() }

// --- 新增 ---
const createVisible = ref(false)
const createLoading = ref(false)
const createFormRef = ref()
const createForm = reactive({ username: '', email: '', password: '', display_name: '', is_superuser: false })
const createRules = {
  username: [{ required: true, message: '请输入用户名' }],
  email: [{ required: true, message: '请输入邮箱' }],
  password: [{ required: true, message: '请输入密码' }, { minLength: 6, message: '至少6位' }],
}

function handleCreate() {
  Object.assign(createForm, { username: '', email: '', password: '', display_name: '', is_superuser: false })
  createVisible.value = true
}

async function handleCreateSubmit() {
  const errors = await createFormRef.value?.validate()
  if (errors) return
  createLoading.value = true
  try {
    await createUser(createForm)
    Message.success('创建成功')
    createVisible.value = false
    fetchData()
  } catch { /* 拦截器已提示 */ } finally { createLoading.value = false }
}

// --- 编辑 ---
const editVisible = ref(false)
const editLoading = ref(false)
const editingId = ref(0)
const editForm = reactive({ email: '', display_name: '', is_active: true, is_superuser: false })

function handleEdit(record: IUser) {
  editingId.value = record.id
  Object.assign(editForm, { email: record.email, display_name: record.display_name || '', is_active: record.is_active, is_superuser: record.is_superuser })
  editVisible.value = true
}

async function handleEditSubmit() {
  editLoading.value = true
  try {
    await updateUser(editingId.value, editForm)
    Message.success('更新成功')
    editVisible.value = false
    fetchData()
  } catch { /* 拦截器已提示 */ } finally { editLoading.value = false }
}

// --- 删除 ---
// 后端用户被工单等历史数据外键引用时删除会返回 500，此时引导改用禁用而非反复重试
async function handleDelete(id: number) {
  try {
    // silentError：不使用拦截器的通用“服务器错误”提示，由本页按场景给出引导文案
    await deleteUser(id, { silentError: true })
    Message.success('删除成功')
    fetchData()
  } catch (err) {
    if (axios.isAxiosError(err) && err.response?.status === 500) {
      Message.error('删除失败：该用户存在历史记录（如工单），无法删除，请在「编辑」中将状态关闭以禁用该账号')
    } else if (axios.isAxiosError(err) && err.response?.status === 404) {
      Message.error('用户不存在或已被删除')
      fetchData()
    } else if (err instanceof Error) {
      Message.error(err.message)
    } else {
      Message.error('删除失败，请稍后重试')
    }
  }
}

// --- 分配角色 ---
const roleVisible = ref(false)
const roleLoading = ref(false)
const roleTargetUser = ref<IUser | null>(null)
const selectedRoleCodes = ref<string[]>([])
const allRoles = ref<IRole[]>([])

// 角色 code→名称映射（列表列渲染用）
const roleNameMap = computed(() => {
  const m: Record<string, string> = {}
  allRoles.value.forEach(r => { m[r.code] = r.name })
  return m
})

async function fetchRoles() {
  try { allRoles.value = (await getRoleList()).data } catch { /* ignore */ }
}

async function handleAssignRoles(record: IUser) {
  roleTargetUser.value = record
  selectedRoleCodes.value = [...record.roles]
  await fetchRoles()
  roleVisible.value = true
}

async function handleRoleSubmit() {
  if (!roleTargetUser.value) return
  roleLoading.value = true
  try {
    await assignUserRoles(roleTargetUser.value.id, { role_codes: selectedRoleCodes.value })
    Message.success('角色分配成功')
    roleVisible.value = false
    fetchData()
  } catch { /* 拦截器已提示 */ } finally { roleLoading.value = false }
}

onMounted(() => { fetchData(); fetchRoles() })
</script>

<style scoped lang="scss">
@use '../../assets/styles/variables' as *;

.user-list {
  display: flex;
  flex-direction: column;
  gap: $spacing-md;
}

.filter-card, .table-card {
  background: $bg-card;
  backdrop-filter: blur(12px);
  border: 1px solid $border-color;
}

.filter-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.text-muted {
  color: $text-disabled;
  font-size: $font-size-sm;
}

.assign-hint {
  color: $text-secondary;
  margin-bottom: $spacing-md;

  strong { color: $color-primary; }
}

.delete-confirm {
  display: inline-block;
  max-width: 260px;
}

.delete-title,
.delete-hint {
  display: block;
}

.delete-hint {
  margin-top: 4px;
  color: $text-disabled;
  font-size: $font-size-xs;
  line-height: 1.5;
}

.role-desc {
  color: $text-disabled;
  font-size: $font-size-xs;
  margin-left: 4px;
}
</style>
