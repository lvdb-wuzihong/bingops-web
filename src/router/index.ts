import { createRouter, createWebHistory } from 'vue-router'
import type { RouteRecordRaw } from 'vue-router'
import { setupRouterGuard } from './guard'
import MainLayout from '../layouts/MainLayout.vue'

const routes: RouteRecordRaw[] = [
  {
    path: '/auth',
    children: [
      {
        path: 'login',
        name: 'Login',
        component: () => import('../views/auth/LoginView.vue'),
        meta: { title: '登录', hidden: true },
      },
      {
        path: 'feishu/callback',
        name: 'FeishuCallback',
        component: () => import('../views/auth/FeishuCallbackView.vue'),
        meta: { title: '飞书登录', hidden: true },
      },
    ],
  },
  {
    // 动态验证码绑定页：登录态外（setup_ticket）与已登录主动绑定共用
    path: '/mfa/bind',
    name: 'MfaBind',
    component: () => import('../views/auth/MfaBindView.vue'),
    meta: { title: '绑定动态验证码', hidden: true },
  },
  {
    path: '/',
    component: MainLayout,
    redirect: '/dashboard',
    meta: { requiresAuth: true },
    children: [
      {
        path: 'dashboard',
        name: 'Dashboard',
        component: () => import('../views/dashboard/DashboardView.vue'),
        meta: { title: '仪表盘', icon: 'icon-dashboard' },
      },
      {
        path: 'cmdb',
        name: 'CMDB',
        redirect: '/cmdb/overview',
        meta: { title: 'CMDB 资源管理', icon: 'icon-storage' },
        children: [
          {
            path: 'overview',
            name: 'AssetOverview',
            component: () => import('../views/cmdb/OverviewView.vue'),
            meta: { title: '资产总览' },
          },
          {
            path: 'search',
            name: 'AssetSearch',
            component: () => import('../views/cmdb/AssetSearchView.vue'),
            meta: { title: '资产搜索' },
          },
          {
            path: 'resources',
            name: 'ResourceList',
            component: () => import('../views/cmdb/AssetList.vue'),
            meta: { title: '资源列表', hidden: true },
          },
          {
            path: 'resources/:id',
            name: 'ResourceDetail',
            component: () => import('../views/cmdb/AssetDetail.vue'),
            meta: { title: '资源详情', hidden: true },
          },
          {
            path: 'models',
            name: 'ModelManagement',
            component: () => import('../views/cmdb/ModelManagement.vue'),
            meta: { title: '模型管理' },
          },
          {
            path: 'tags',
            name: 'TagManagement',
            component: () => import('../views/cmdb/TagManagement.vue'),
            meta: { title: '标签管理' },
          },
          {
            path: 'apps',
            name: 'BusinessAppList',
            component: () => import('../views/cmdb/BusinessAppList.vue'),
            meta: { title: '业务应用' },
          },
          {
            path: 'apps/:id/topology',
            name: 'AppTopology',
            component: () => import('../views/cmdb/AppTopologyView.vue'),
            meta: { title: '应用关系视图', hidden: true },
          },
          {
            path: 'changes',
            name: 'ChangeLogList',
            component: () => import('../views/cmdb/ChangeLogList.vue'),
            meta: { title: '变更审计' },
          },
          {
            path: 'sync-tasks',
            name: 'SyncTaskList',
            component: () => import('../views/cmdb/SyncTaskList.vue'),
            meta: { title: '同步任务' },
          },
        ],
      },
      {
        path: 'jobs',
        name: 'Jobs',
        redirect: '/jobs/runbooks',
        meta: { title: '作业管理', icon: 'icon-code' },
        children: [
          {
            path: 'runbooks',
            name: 'RunbookList',
            component: () => import('../views/deploy/RunbookList.vue'),
            meta: { title: 'Runbook 管理' },
          },
          {
            path: 'executions',
            name: 'JobExecutionList',
            component: () => import('../views/deploy/JobExecutionList.vue'),
            meta: { title: '执行记录' },
          },
          {
            path: 'executions/:id',
            name: 'JobExecutionDetail',
            component: () => import('../views/deploy/JobExecutionDetail.vue'),
            meta: { title: '执行详情', hidden: true },
          },
          {
            path: 'credentials',
            name: 'CredentialList',
            component: () => import('../views/jobs/CredentialList.vue'),
            meta: { title: '凭据目录' },
          },
          {
            path: 'gateways',
            name: 'GatewayList',
            component: () => import('../views/jobs/GatewayList.vue'),
            meta: { title: '中转网关' },
          },
        ],
      },
      {
        path: 'deploy',
        name: 'Deploy',
        component: () => import('../views/deploy/DeployView.vue'),
        meta: { title: '部署管理', icon: 'icon-cloud-download' },
      },
      {
        path: 'monitor',
        name: 'Monitor',
        redirect: '/monitor/alerts',
        meta: { title: '告警中心', icon: 'icon-notification' },
        children: [
          {
            path: 'alerts',
            name: 'MetricAlertList',
            component: () => import('../views/monitor/MetricAlertList.vue'),
            meta: { title: '指标告警' },
          },
          {
            path: 'log-alerts',
            name: 'LogAlertList',
            component: () => import('../views/monitor/LogAlertList.vue'),
            meta: { title: '日志告警' },
          },
          {
            path: 'sources',
            name: 'MonitoringSourceList',
            component: () => import('../views/monitor/MonitoringSourceList.vue'),
            meta: { title: '数据源管理' },
          },
          {
            path: 'notify-channels',
            name: 'NotifyChannelList',
            component: () => import('../views/monitor/NotifyChannelList.vue'),
            meta: { title: '通知渠道' },
          },
          {
            path: 'rules',
            name: 'AlertRuleList',
            component: () => import('../views/monitor/AlertRuleList.vue'),
            meta: { title: '告警规则' },
          },
          {
            // 字段多且带 SQL 编辑器，弹窗装不下：整页编辑（:id 缺省 = 新增）
            path: 'rules/edit/:id?',
            name: 'AlertRuleEdit',
            component: () => import('../views/monitor/AlertRuleEditView.vue'),
            meta: { title: '告警规则编辑', hidden: true },
          },
          {
            path: 'mutes',
            name: 'AlertMuteList',
            component: () => import('../views/monitor/AlertMuteList.vue'),
            meta: { title: '告警屏蔽' },
          },
        ],
      },
      {
        // 飞书卡片「事件详情」按钮落地页：路径固定为 /alerts/events/{event_id}（绝对路径子路由，渲染在 MainLayout 内）
        path: '/alerts/events/:id',
        name: 'AlertEventDetail',
        component: () => import('../views/monitor/AlertEventDetailView.vue'),
        meta: { title: '告警事件详情', hidden: true },
      },
      {
        path: 'tickets',
        name: 'Tickets',
        redirect: '/tickets/list',
        meta: { title: '工单系统', icon: 'icon-file' },
        children: [
          {
            path: 'list/:id?',
            name: 'TicketList',
            component: () => import('../views/tickets/TicketView.vue'),
            meta: { title: '工单列表' },
          },
          {
            path: 'config',
            name: 'TicketConfig',
            component: () => import('../views/tickets/TicketConfigView.vue'),
            meta: { title: '工单配置' },
          },
          {
            path: 'stats',
            name: 'TicketStats',
            component: () => import('../views/tickets/TicketStatsView.vue'),
            meta: { title: '统计报表' },
          },
        ],
      },
      {
        path: 'changes',
        name: 'ChangeManagement',
        redirect: '/changes/list',
        meta: { title: '变更管理', icon: 'icon-swap' },
        children: [
          {
            path: 'list',
            name: 'ChangeList',
            component: () => import('../views/change/ChangeListView.vue'),
            meta: { title: '变更列表' },
          },
          {
            path: 'create',
            name: 'ChangeCreate',
            component: () => import('../views/change/ChangeCreateView.vue'),
            meta: { title: '新建变更', hidden: true },
          },
          {
            path: ':id(\\d+)',
            name: 'ChangeDetail',
            component: () => import('../views/change/ChangeDetailView.vue'),
            meta: { title: '变更详情', hidden: true },
          },
          {
            path: 'approvals',
            name: 'ChangeApprovalList',
            component: () => import('../views/change/ChangeApprovalListView.vue'),
            meta: { title: '审批中心' },
          },
          {
            path: 'approvers',
            name: 'ChangeApproverList',
            component: () => import('../views/change/ChangeApproverView.vue'),
            meta: { title: '审批人配置' },
          },
          {
            path: 'slos',
            name: 'ChangeSloList',
            component: () => import('../views/change/ChangeSloView.vue'),
            meta: { title: 'SLO 与预算' },
          },
          {
            path: 'freezes',
            name: 'ChangeFreezeList',
            component: () => import('../views/change/ChangeFreezeView.vue'),
            meta: { title: '封禁日历' },
          },
        ],
      },
      {
        path: 'system',
        name: 'System',
        redirect: '/system/users',
        meta: { title: '系统管理', icon: 'icon-settings' },
        children: [
          {
            path: 'users',
            name: 'UserList',
            component: () => import('../views/system/UserList.vue'),
            meta: { title: '用户管理' },
          },
          {
            path: 'roles',
            name: 'RoleList',
            component: () => import('../views/system/RoleList.vue'),
            meta: { title: '角色管理' },
          },
        ],
      },
    ],
  },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
})

setupRouterGuard(router)

export default router
