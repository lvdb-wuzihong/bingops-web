<template>
  <div class="change-freeze">
    <div class="header-card">
      <div class="header-main">
        <div>
          <div class="panel-title">变更封禁日历</div>
          <div class="panel-desc">
            封禁窗口内的变更与任务下发会被门控拦截；scope 留空表示全局封禁（影响所有模型）。
          </div>
        </div>
        <a-space>
          <a-switch v-model="activeOnly" size="small" @change="fetchFreezes">
            <template #checked>仅生效中</template>
            <template #unchecked>全部窗口</template>
          </a-switch>
          <a-button @click="fetchFreezes">
            <template #icon><icon-refresh /></template>
          </a-button>
          <a-button v-if="canCreate" type="primary" @click="openCreate">
            <template #icon><icon-plus /></template>新建封禁
          </a-button>
        </a-space>
      </div>

      <!-- 月历 -->
      <div class="cal-toolbar">
        <a-button size="small" @click="shiftMonth(-1)"><template #icon><icon-left /></template></a-button>
        <span class="cal-month">{{ monthLabel }}</span>
        <a-button size="small" @click="goToday">本月</a-button>
        <a-button size="small" @click="shiftMonth(1)"><template #icon><icon-right /></template></a-button>
      </div>
      <div class="cal-grid">
        <div v-for="w in WEEK_HEADERS" :key="w" class="cal-week-head">{{ w }}</div>
        <div
          v-for="cell in calendarCells"
          :key="cell.dateStr"
          class="cal-cell"
          :class="{ 'is-out': !cell.inMonth, 'is-today': cell.isToday }"
        >
          <div class="cal-day">{{ cell.day }}</div>
          <div class="cal-bars">
            <div
              v-for="f in cell.freezes.slice(0, 2)"
              :key="f.id"
              class="freeze-bar"
              :class="`is-${freezeState(f)}`"
              :title="`${f.name}（${formatTime(f.starts_at)} ~ ${formatTime(f.ends_at)}）`"
            >
              {{ f.name }}
            </div>
            <div v-if="cell.freezes.length > 2" class="freeze-more">+{{ cell.freezes.length - 2 }}</div>
          </div>
        </div>
      </div>
    </div>

    <a-card :bordered="false" class="list-card">
      <PageError v-if="loadError && !freezes.length" description="封禁窗口加载失败" :loading="loading" @retry="fetchFreezes" />
      <a-table v-else :data="freezes" :loading="loading" :columns="columns" :pagination="false" size="small" row-key="id">
        <template #name="{ record }">
          <span class="freeze-name">{{ record.name }}</span>
        </template>
        <template #scope="{ record }">
          <a-space v-if="(record.scope || []).length" wrap size="mini">
            <a-tag v-for="s in record.scope" :key="s" size="small">{{ s }}</a-tag>
          </a-space>
          <a-tag v-else size="small" color="red">全局</a-tag>
        </template>
        <template #state="{ record }">
          <a-tag size="small" :color="FREEZE_STATE_MAP[freezeState(record)].color">
            {{ FREEZE_STATE_MAP[freezeState(record)].text }}
          </a-tag>
        </template>
        <template #window="{ record }">{{ formatTime(record.starts_at) }} ~ {{ formatTime(record.ends_at) }}</template>
        <template #reason="{ record }">{{ record.reason || '-' }}</template>
        <template #actions="{ record }">
          <a-popconfirm v-if="canDelete" content="确定删除该封禁窗口？" @ok="handleDelete(record.id)">
            <a-button type="text" size="small" status="danger">
              <template #icon><icon-delete /></template>
            </a-button>
          </a-popconfirm>
          <span v-else>-</span>
        </template>
        <template #empty><a-empty description="暂无封禁窗口" /></template>
      </a-table>
    </a-card>

    <!-- 新建封禁弹窗 -->
    <a-modal
      v-model:visible="formVisible"
      title="新建封禁窗口"
      :width="520"
      :ok-loading="creating"
      unmount-on-close
      @ok="handleCreate"
      @cancel="formVisible = false"
    >
      <a-form :model="form" layout="vertical">
        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item label="名称" required>
              <a-input v-model="form.name" placeholder="如：双十一封网" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="原因">
              <a-input v-model="form.reason" placeholder="可选" />
            </a-form-item>
          </a-col>
        </a-row>
        <a-form-item label="限定模型（留空为全局封禁）">
          <a-input-tag v-model="form.scope" placeholder="模型 code，如 aliyun_ecs，回车添加" allow-clear />
        </a-form-item>
        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item label="开始时间" required>
              <a-date-picker v-model="form.starts_at" show-time value-format="YYYY-MM-DD HH:mm:ss" style="width: 100%" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="结束时间" required>
              <a-date-picker v-model="form.ends_at" show-time value-format="YYYY-MM-DD HH:mm:ss" style="width: 100%" />
            </a-form-item>
          </a-col>
        </a-row>
      </a-form>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { Message } from '@arco-design/web-vue'
import {
  IconDelete,
  IconLeft,
  IconPlus,
  IconRefresh,
  IconRight,
} from '@arco-design/web-vue/es/icon'
import * as changeApi from '../../api/change'
import type { IChangeFreeze } from '../../api/change'
import { useUserStore } from '../../stores/user'
import PageError from '../../components/PageError.vue'

const userStore = useUserStore()

const canCreate = computed(() => userStore.hasPermission('change_freeze:create'))
const canDelete = computed(() => userStore.hasPermission('change_freeze:delete'))

// ---------- 列表数据 ----------
const loading = ref(false)
const loadError = ref(false)
const freezes = ref<IChangeFreeze[]>([])
const activeOnly = ref(false)

const FREEZE_STATE_MAP: Record<string, { text: string; color: string }> = {
  active: { text: '生效中', color: 'red' },
  upcoming: { text: '未开始', color: 'blue' },
  past: { text: '已结束', color: 'gray' },
}

const columns = [
  { title: '名称', slotName: 'name', width: 180 },
  { title: '范围', slotName: 'scope', width: 160 },
  { title: '状态', slotName: 'state', width: 86 },
  { title: '时间窗口', slotName: 'window', width: 290 },
  { title: '原因', slotName: 'reason', ellipsis: true, tooltip: true },
  { title: '操作', slotName: 'actions', width: 64 },
]

function formatTime(t: string | null): string {
  if (!t) return '-'
  return new Date(t).toLocaleString('zh-CN', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  })
}

function freezeState(f: IChangeFreeze): 'active' | 'upcoming' | 'past' {
  const now = Date.now()
  const start = new Date(f.starts_at).getTime()
  const end = new Date(f.ends_at).getTime()
  if (now < start) return 'upcoming'
  if (now > end) return 'past'
  return 'active'
}

async function fetchFreezes() {
  loading.value = true
  loadError.value = false
  try {
    freezes.value = (await changeApi.getChangeFreezes(activeOnly.value)).data
  } catch {
    loadError.value = true
  } finally {
    loading.value = false
  }
}

// ---------- 月历 ----------
const WEEK_HEADERS = ['一', '二', '三', '四', '五', '六', '日']

interface ICalendarCell {
  dateStr: string
  day: number
  inMonth: boolean
  isToday: boolean
  freezes: IChangeFreeze[]
}

const cursor = ref(new Date())

const monthLabel = computed(() => `${cursor.value.getFullYear()} 年 ${cursor.value.getMonth() + 1} 月`)

function toDateStr(d: Date): string {
  const y = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${y}-${mm}-${dd}`
}

const calendarCells = computed<ICalendarCell[]>(() => {
  const y = cursor.value.getFullYear()
  const m = cursor.value.getMonth()
  // 周一为一周起点：getDay() 周日=0 映射到时下标 6
  const firstWeekday = (new Date(y, m, 1).getDay() + 6) % 7
  const daysInMonth = new Date(y, m + 1, 0).getDate()
  const totalCells = Math.ceil((firstWeekday + daysInMonth) / 7) * 7
  const todayStr = toDateStr(new Date())
  const ranges = freezes.value.map(f => ({
    freeze: f,
    start: new Date(f.starts_at).getTime(),
    end: new Date(f.ends_at).getTime(),
  }))
  const cells: ICalendarCell[] = []
  for (let i = 0; i < totalCells; i++) {
    const d = new Date(y, m, 1 - firstWeekday + i)
    const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
    const dayEnd = dayStart + 24 * 3600 * 1000
    const dateStr = toDateStr(d)
    const matched = ranges
      .filter(r => r.start < dayEnd && r.end > dayStart)
      .map(r => r.freeze)
    cells.push({
      dateStr,
      day: d.getDate(),
      inMonth: d.getMonth() === m,
      isToday: dateStr === todayStr,
      freezes: matched,
    })
  }
  return cells
})

function shiftMonth(delta: number) {
  cursor.value = new Date(cursor.value.getFullYear(), cursor.value.getMonth() + delta, 1)
}

function goToday() {
  cursor.value = new Date()
}

// ---------- 新建 ----------
const formVisible = ref(false)
const creating = ref(false)
const form = reactive<{ name: string; reason: string; scope: string[]; starts_at: string; ends_at: string }>({
  name: '',
  reason: '',
  scope: [],
  starts_at: '',
  ends_at: '',
})

function openCreate() {
  Object.assign(form, { name: '', reason: '', scope: [], starts_at: '', ends_at: '' })
  formVisible.value = true
}

async function handleCreate() {
  if (!form.name.trim() || !form.starts_at || !form.ends_at) {
    Message.warning('名称与起止时间必填')
    return
  }
  const startMs = new Date(form.starts_at).getTime()
  const endMs = new Date(form.ends_at).getTime()
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
    Message.warning('时间格式不正确')
    return
  }
  if (endMs <= startMs) {
    Message.warning('结束时间必须晚于开始时间')
    return
  }
  creating.value = true
  try {
    await changeApi.createChangeFreeze({
      name: form.name.trim(),
      reason: form.reason.trim() || null,
      scope: form.scope.length ? form.scope : null,
      starts_at: new Date(form.starts_at).toISOString(),
      ends_at: new Date(form.ends_at).toISOString(),
    })
    Message.success('封禁窗口已创建')
    formVisible.value = false
    await fetchFreezes()
  } catch { /* 拦截器已提示 */ } finally {
    creating.value = false
  }
}

async function handleDelete(id: number) {
  try {
    await changeApi.deleteChangeFreeze(id)
    Message.success('已删除')
    await fetchFreezes()
  } catch { /* 拦截器已提示 */ }
}

onMounted(fetchFreezes)
</script>

<style scoped lang="scss">
@use '../../assets/styles/variables' as *;

.change-freeze { width: 100%; }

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
  flex-wrap: wrap;
}

.panel-title { font-size: $font-size-lg; font-weight: 600; color: $text-primary; }
.panel-desc { margin-top: $spacing-xs; font-size: $font-size-xs; color: $text-hint; }

.cal-toolbar {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
  margin: $spacing-md 0 $spacing-sm;
}

.cal-month {
  font-size: $font-size-base;
  font-weight: 600;
  color: $text-primary;
  min-width: 110px;
  text-align: center;
}

.cal-grid {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  border-top: 1px solid $border-color-light;
  border-left: 1px solid $border-color-light;
}

.cal-week-head {
  padding: $spacing-xs 0;
  text-align: center;
  font-size: $font-size-xs;
  font-weight: 600;
  color: $text-hint;
  background: rgba(22, 119, 255, 0.04);
  border-right: 1px solid $border-color-light;
  border-bottom: 1px solid $border-color-light;
}

.cal-cell {
  min-height: 78px;
  padding: 4px 6px;
  border-right: 1px solid $border-color-light;
  border-bottom: 1px solid $border-color-light;
  background: $bg-secondary;

  &.is-out {
    background: rgba(0, 0, 0, 0.015);
    .cal-day { color: $text-disabled; }
  }

  &.is-today {
    background: rgba(22, 119, 255, 0.06);
    .cal-day {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 20px;
      height: 20px;
      border-radius: 50%;
      background: $color-primary;
      color: #fff;
      font-weight: 600;
    }
  }
}

.cal-day {
  font-size: $font-size-xs;
  color: $text-body;
  line-height: 20px;
  margin-bottom: 2px;
}

.cal-bars {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.freeze-bar {
  padding: 1px 4px;
  border-radius: 3px;
  font-size: 11px;
  line-height: 16px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;

  &.is-active {
    color: $color-danger;
    background: rgba(255, 77, 79, 0.12);
  }

  &.is-upcoming {
    color: $color-primary;
    background: rgba(22, 119, 255, 0.1);
  }

  &.is-past {
    color: $text-hint;
    background: rgba(134, 144, 156, 0.14);
  }
}

.freeze-more {
  font-size: 11px;
  color: $text-hint;
}

.list-card { background: $bg-card; border: 1px solid $border-color-light; }
.freeze-name { font-weight: 600; color: $text-body; }
</style>
