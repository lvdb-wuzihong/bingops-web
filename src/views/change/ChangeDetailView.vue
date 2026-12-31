<template>
  <div class="change-detail">
    <!-- 顶部操作条：sticky 常驻 -->
    <div class="edit-bar">
      <a-button @click="goBack">
        <template #icon><icon-left /></template>返回变更列表
      </a-button>
      <div class="edit-bar-title">
        <template v-if="detail">
          <span class="mono-text">{{ detail.change_no }}</span>
          <span class="title-text">{{ detail.title }}</span>
          <a-tag size="small" :color="CHANGE_STATUS_MAP[detail.status]?.color || 'gray'">
            {{ CHANGE_STATUS_MAP[detail.status]?.text || detail.status }}
          </a-tag>
          <a-tag size="small" :color="CHANGE_TYPE_MAP[detail.determined_type]?.color || 'gray'">
            {{ CHANGE_TYPE_MAP[detail.determined_type]?.text || detail.determined_type }}
          </a-tag>
          <a-tag size="small" :color="CHANGE_RISK_MAP[detail.risk_level]?.color || 'gray'">
            风险{{ CHANGE_RISK_MAP[detail.risk_level]?.text || detail.risk_level }}
          </a-tag>
          <a-tag v-if="detail.high_priority" size="small" color="purple">高优</a-tag>
        </template>
        <span v-else>变更详情</span>
      </div>
      <a-space v-if="detail">
        <a-button size="small" :loading="loading" @click="fetchDetail">
          <template #icon><icon-refresh /></template>
        </a-button>
        <a-button v-if="canSyncDiff" size="small" :loading="acting === 'sync'" @click="handleSyncDiff">同步文件变更</a-button>
        <a-popconfirm v-if="canConfirm" content="确认后将重新自动分级并进入门禁/验证流程，确定提交？" @ok="handleConfirm">
          <a-button size="small" type="primary" :loading="acting === 'confirm'">确认提交</a-button>
        </a-popconfirm>
        <a-popconfirm v-if="canCancel" content="取消后不可恢复，确定取消该变更？" @ok="handleCancel">
          <a-button size="small" status="danger" :loading="acting === 'cancel'">取消变更</a-button>
        </a-popconfirm>
        <a-button v-if="canRecheck" size="small" :loading="acting === 'recheck'" @click="handleRecheck">重新裁决</a-button>
        <a-button v-if="canUnfreeze" size="small" type="primary" :loading="acting === 'unfreeze'" @click="handleUnfreeze">申请解冻特批</a-button>
        <a-button v-if="canPriorityJump" size="small" type="primary" :loading="acting === 'jump'" @click="handlePriorityJump">申请插队</a-button>
      </a-space>
    </div>

    <PageError v-if="loadError && !detail" :description="`变更单 #${changeId} 加载失败`" :loading="loading" @retry="fetchDetail" />
    <a-spin v-else :loading="loading" style="width: 100%">
      <div v-if="detail" class="detail-body">
        <!-- 待确认阶段提示（仅历史待确认单兼容流程；新提交的变更已自动分级并进入门禁/验证） -->
        <a-alert v-if="detail.status === 'pending_confirmation'" type="info">
          <template #title>历史待确认单：待确认影响范围与文件变更</template>
          新流程提交后系统已自动解析影响对象、自动分级并进入门禁/验证；本提示仅针对历史待确认单：请核对影响对象与文件变更后点击顶部「确认提交」，将重新自动分级并进入门禁裁决。确认前可随时取消变更。
        </a-alert>
        <!-- ===== 基本信息 ===== -->
        <a-card title="基本信息" :bordered="false" class="panel">
          <a-descriptions :column="3" size="small" class="desc">
            <a-descriptions-item label="提交人">{{ userName(detail.creator_id) }}</a-descriptions-item>
            <a-descriptions-item label="来源">{{ CHANGE_SOURCE_MAP[detail.source] || detail.source }}</a-descriptions-item>
            <a-descriptions-item label="变更性质">{{ CHANGE_FIX_KIND_MAP[detail.fix_kind] || detail.fix_kind }}</a-descriptions-item>
            <a-descriptions-item label="声明级别">{{ CHANGE_TYPE_MAP[detail.declared_type]?.text || detail.declared_type }}</a-descriptions-item>
            <a-descriptions-item label="判定级别">{{ CHANGE_TYPE_MAP[detail.determined_type]?.text || detail.determined_type }}</a-descriptions-item>
            <a-descriptions-item label="需人工审批">{{ detail.requires_approval ? '是' : '否' }}</a-descriptions-item>
            <a-descriptions-item label="主应用">
              <template v-if="detail.primary_business_app_id">{{ appName(detail.primary_business_app_id) }}</template>
              <span v-else>-</span>
            </a-descriptions-item>
            <a-descriptions-item label="基线版本">
              <span class="mono-text">{{ detail.previous_code_ref || '-' }}</span>
            </a-descriptions-item>
            <a-descriptions-item label="目标版本">
              <span class="mono-text">{{ detail.code_ref || '-' }}</span>
            </a-descriptions-item>
            <a-descriptions-item label="灰度阶梯">
              {{ detail.gray_scale.length ? detail.gray_scale.join(' → ') + '%' : '按级别默认' }}
            </a-descriptions-item>
            <a-descriptions-item label="观察时长">{{ detail.observe_secs ? `${detail.observe_secs}s` : '默认' }}</a-descriptions-item>
            <a-descriptions-item label="高优先级">{{ detail.high_priority ? '是' : '否' }}</a-descriptions-item>
            <a-descriptions-item label="外部链接">
              <a-link v-if="detail.external_url" :href="detail.external_url" target="_blank">{{ detail.external_url }}</a-link>
              <span v-else>-</span>
            </a-descriptions-item>
            <a-descriptions-item label="仓库地址">
              <span v-if="detail.repo_url" class="break-text">{{ detail.repo_url }}</span>
              <span v-else>-</span>
            </a-descriptions-item>
            <a-descriptions-item label="创建时间">{{ formatTime(detail.created_at) }}</a-descriptions-item>
            <a-descriptions-item v-if="detail.approved_at" label="放行时间">{{ formatTime(detail.approved_at) }}</a-descriptions-item>
            <a-descriptions-item v-if="detail.frozen_at" label="冻结时间">{{ formatTime(detail.frozen_at) }}</a-descriptions-item>
            <a-descriptions-item label="更新时间">{{ formatTime(detail.updated_at) }}</a-descriptions-item>
            <a-descriptions-item v-if="detail.status_reason" label="状态原因" :span="3">{{ detail.status_reason }}</a-descriptions-item>
            <a-descriptions-item label="变更描述" :span="3">
              <span class="pre-text">{{ detail.description || '-' }}</span>
            </a-descriptions-item>
            <a-descriptions-item v-if="detail.rollback_cmd" label="回滚方案" :span="3">
              <pre class="code-pre">{{ detail.rollback_cmd }}</pre>
            </a-descriptions-item>
            <a-descriptions-item v-if="detail.emergency_justification" label="紧急变更说明" :span="3">
              <span class="pre-text">{{ detail.emergency_justification }}</span>
            </a-descriptions-item>
          </a-descriptions>
        </a-card>

        <!-- ===== 自动分级快照 ===== -->
        <a-card title="自动分级快照" :bordered="false" class="panel">
          <template v-if="hasGrading">
            <div class="grading-head">
              <a-tag size="small" :color="CHANGE_TYPE_MAP[grading.determined_type || '']?.color || 'gray'">
                {{ CHANGE_TYPE_MAP[grading.determined_type || '']?.text || grading.determined_type || '-' }}
              </a-tag>
              <a-tag size="small" :color="CHANGE_RISK_MAP[grading.risk_level || '']?.color || 'gray'">
                风险 {{ CHANGE_RISK_MAP[grading.risk_level || '']?.text || grading.risk_level || '-' }}
              </a-tag>
              <a-tag size="small" :color="grading.requires_approval ? 'orange' : 'green'">
                {{ grading.requires_approval ? '需人工审批' : '无需审批' }}
              </a-tag>
              <a-tag v-if="grading.has_active_p1_incident" size="small" color="red">存在活跃 P1+ 告警</a-tag>
              <span v-if="gradingThreshold" class="grading-threshold">
                单文件行数阈值：{{ gradingThreshold }}
              </span>
              <span v-if="grading.affected_app_ids?.length" class="grading-threshold">
                已确认应用 {{ grading.affected_app_ids.length }} 个
              </span>
            </div>
            <ul v-if="grading.reasons?.length" class="reason-list">
              <li v-for="(r, i) in grading.reasons" :key="i">{{ r }}</li>
            </ul>
            <div v-if="grading.triggers?.length" class="trigger-line">
              <span class="muted-label">命中规则</span>
              <a-space wrap size="mini">
                <a-tag v-for="t in grading.triggers" :key="t" size="small">{{ CHANGE_RULE_MAP[t] || t }}</a-tag>
              </a-space>
            </div>
          </template>
          <a-empty v-else :description="detail.status === 'collecting' ? '自动分级中…' : detail.status === 'pending_confirmation' ? '确认提交后生成自动分级快照' : '暂无分级快照'" />
        </a-card>

        <!-- ===== 影响对象 ===== -->
        <a-card title="影响对象" :bordered="false" class="panel">
          <template #extra>
            <a-space v-if="canUpdate">
              <a-button size="small" :loading="acting === 'resolve'" @click="handleResolveImpacts">重新解析</a-button>
              <a-button size="small" type="primary" @click="openAddTarget">
                <template #icon><icon-plus /></template>手工添加
              </a-button>
            </a-space>
          </template>
          <a-alert v-if="suggestedCount" type="warning" class="block-alert">
            存在 {{ suggestedCount }} 个待确认的建议对象：仅「已确认」对象参与自动分级、错误预算与门禁裁决，请人工确认或拒绝。
          </a-alert>
          <a-alert v-if="suggestedCriticalCount" type="error" class="block-alert">
            待确认对象中包含 {{ suggestedCriticalCount }} 个核心链路业务应用（critical），确认后会立即影响分级与审批要求，请优先处理。
          </a-alert>
          <a-table
            :data="detail.impact_targets"
            :columns="targetColumns"
            :pagination="false"
            size="small"
            row-key="id"
          >
            <template #target_type="{ record }">
              <a-tag size="small" :color="record.target_type === 'business_app' ? 'arcoblue' : 'cyan'">
                {{ record.target_type === 'business_app' ? '业务应用' : '资源' }}
              </a-tag>
            </template>
            <template #target="{ record }">
              <template v-if="record.target_type === 'business_app'">
                <span>{{ appName(record.target_id) }}</span>
                <div class="row-sub">#{{ record.target_id }}</div>
              </template>
              <template v-else>
                <a-link v-if="resourceExists(record.target_id)" @click="goResource(record.target_id)">
                  {{ resourceName(record.target_id) }}
                </a-link>
                <span v-else>{{ resourceName(record.target_id) }}</span>
                <div class="row-sub">#{{ record.target_id }}</div>
              </template>
            </template>
            <template #source="{ record }">
              <a-tag size="small" :color="IMPACT_SOURCE_MAP[record.source]?.color || 'gray'">
                {{ IMPACT_SOURCE_MAP[record.source]?.text || record.source }}
              </a-tag>
            </template>
            <template #status="{ record }">
              <a-tag size="small" :color="IMPACT_STATUS_MAP[record.status]?.color || 'gray'">
                {{ IMPACT_STATUS_MAP[record.status]?.text || record.status }}
              </a-tag>
            </template>
            <template #confidence="{ record }">
              {{ record.confidence ? (IMPACT_CONFIDENCE_MAP[record.confidence] || record.confidence) : '-' }}
            </template>
            <template #evidence="{ record }">
              <a-tooltip v-if="evidenceText(record.evidence)" :content="evidenceText(record.evidence)">
                <span class="evidence-text">{{ evidenceText(record.evidence) }}</span>
              </a-tooltip>
              <span v-else>-</span>
            </template>
            <template #confirmed="{ record }">
              <template v-if="record.confirmed_by">
                {{ userName(record.confirmed_by) }}
                <div class="row-sub">{{ formatTime(record.confirmed_at) }}</div>
              </template>
              <span v-else>-</span>
            </template>
            <template #target_actions="{ record }">
              <a-space v-if="canUpdate && record.status === 'suggested'" size="mini">
                <a-button type="text" size="mini" status="success" @click="patchTarget(record, 'confirmed')">确认</a-button>
                <a-button type="text" size="mini" status="danger" @click="patchTarget(record, 'rejected')">拒绝</a-button>
              </a-space>
              <span v-else>-</span>
            </template>
            <template #empty><a-empty description="暂无影响对象" /></template>
          </a-table>
        </a-card>

        <!-- ===== 文件变更明细 ===== -->
        <a-card title="文件变更明细" :bordered="false" class="panel">
          <template #extra>
            <a-button v-if="canSyncDiff" size="small" :loading="acting === 'sync'" @click="handleSyncDiff">
              <template #icon><icon-refresh /></template>同步文件变更
            </a-button>
          </template>
          <a-table :data="detail.files" :columns="fileColumns" :pagination="false" size="small" row-key="id">
            <template #file_path="{ record }"><span class="mono-text">{{ record.file_path }}</span></template>
            <template #file_kind="{ record }">
              <a-tag size="small" :color="CHANGE_FILE_KIND_MAP[record.file_kind]?.color || 'gray'">
                {{ CHANGE_FILE_KIND_MAP[record.file_kind]?.text || record.file_kind }}
              </a-tag>
            </template>
            <template #additions="{ record }"><span class="text-add">+{{ record.additions }}</span></template>
            <template #deletions="{ record }"><span class="text-del">-{{ record.deletions }}</span></template>
            <template #empty><a-empty :description="canSyncDiff ? '暂无文件变更明细，可点击「同步文件变更」拉取' : '暂无文件变更明细（可由外部 Git Diff 同步或 CI 上报写入）'" /></template>
          </a-table>
        </a-card>

        <!-- ===== 验证阶段 ===== -->
        <a-card title="验证阶段" :bordered="false" class="panel">
          <a-table :data="detail.verification_stages" :columns="stageColumns" :pagination="false" size="small" row-key="id">
            <template #stage="{ record }">{{ VERIFY_STAGE_MAP[record.stage] || record.stage }}</template>
            <template #required="{ record }">
              <a-tag size="small" :color="record.required ? 'arcoblue' : 'gray'">{{ record.required ? '必需' : '可选' }}</a-tag>
            </template>
            <template #stage_status="{ record }">
              <a-tag size="small" :color="VERIFY_STAGE_STATUS_MAP[record.status]?.color || 'gray'">
                {{ VERIFY_STAGE_STATUS_MAP[record.status]?.text || record.status }}
              </a-tag>
            </template>
            <template #summary="{ record }">{{ record.summary || '-' }}</template>
            <template #report_url="{ record }">
              <a-link v-if="record.report_url" :href="record.report_url" target="_blank">查看报告</a-link>
              <span v-else>-</span>
            </template>
            <template #stage_time="{ record }">
              <div class="row-sub">{{ formatTime(record.started_at) }}</div>
              <div class="row-sub">{{ formatTime(record.finished_at) }}</div>
            </template>
            <template #empty><a-empty description="暂无验证阶段（确认提交后按配置进入 CI 验证）" /></template>
          </a-table>
        </a-card>

        <!-- ===== 最新门禁决策 ===== -->
        <a-card title="最新门禁决策" :bordered="false" class="panel">
          <template v-if="detail.latest_gate_decision">
            <a-descriptions :column="3" size="small" class="desc">
              <a-descriptions-item label="裁决类型">
                {{ GATE_DECISION_TYPE_MAP[detail.latest_gate_decision.decision_type] || detail.latest_gate_decision.decision_type }}
              </a-descriptions-item>
              <a-descriptions-item label="放行结论">
                <a-tag size="small" :color="detail.latest_gate_decision.approved ? 'green' : 'red'">
                  {{ detail.latest_gate_decision.approved ? '放行' : '未放行' }}
                </a-tag>
              </a-descriptions-item>
              <a-descriptions-item label="需人工审批">{{ detail.latest_gate_decision.require_approval ? '是' : '否' }}</a-descriptions-item>
              <a-descriptions-item label="灰度阶梯">
                {{ detail.latest_gate_decision.gray_scale.length ? detail.latest_gate_decision.gray_scale.join(' → ') + '%' : '-' }}
              </a-descriptions-item>
              <a-descriptions-item label="观察时长">{{ detail.latest_gate_decision.observe_secs }}s</a-descriptions-item>
              <a-descriptions-item label="裁决时间">{{ formatTime(detail.latest_gate_decision.created_at) }}</a-descriptions-item>
              <a-descriptions-item label="决策说明" :span="3">{{ detail.latest_gate_decision.reason || '-' }}</a-descriptions-item>
              <a-descriptions-item v-if="detail.latest_gate_decision.rules_triggered.length" label="命中规则" :span="3">
                <a-space wrap size="mini">
                  <a-tag v-for="r in detail.latest_gate_decision.rules_triggered" :key="r" size="small">
                    {{ CHANGE_RULE_MAP[r] || r }}
                  </a-tag>
                </a-space>
              </a-descriptions-item>
              <a-descriptions-item v-if="gateWorstPercent !== null" label="最差预算剩余" :span="3">
                <span :class="worstPercentClass">{{ gateWorstPercent.toFixed(1) }}%</span>
              </a-descriptions-item>
            </a-descriptions>
            <template v-if="gateBudgetApps.length">
              <div class="section-sub-title">预算快照</div>
              <a-table :data="gateBudgetApps" :columns="budgetColumns" :pagination="false" size="small" row-key="business_app_id">
                <template #budget_app="{ record }">{{ appName(record.business_app_id) }}</template>
                <template #budget_target="{ record }">{{ record.has_slo && record.target ? (record.target * 100).toFixed(3) + '%' : '无 SLO' }}</template>
                <template #budget_allowed="{ record }">{{ record.has_slo ? formatMins(record.allowed_downtime_minutes) : '-' }}</template>
                <template #budget_consumed="{ record }">{{ formatMins(record.consumed_downtime_minutes) }}</template>
                <template #budget_remaining="{ record }">
                  <a-progress
                    :percent="Math.round(record.remaining_ratio * 100)"
                    :status="record.remaining_ratio < 0.2 ? 'danger' : record.remaining_ratio < 0.5 ? 'warning' : 'success'"
                    size="small"
                    :show-text="false"
                    class="budget-progress"
                  />
                  {{ (record.remaining_ratio * 100).toFixed(1) }}%
                </template>
                <template #budget_incident="{ record }">{{ formatTime(record.last_incident_at) }}</template>
                <template #budget_failed="{ record }">{{ record.consecutive_failed_changes }}</template>
              </a-table>
            </template>
            <a-alert v-if="gateSnapshotError" type="warning" class="block-alert">预算快照异常：{{ gateSnapshotError }}</a-alert>
          </template>
          <a-empty v-else description="尚未进行门禁裁决（验证通过后自动触发）" />
        </a-card>

        <!-- ===== 审批记录 ===== -->
        <a-card title="审批记录" :bordered="false" class="panel">
          <a-table :data="detail.approvals" :columns="approvalColumns" :pagination="false" size="small" row-key="id">
            <template #approval_type="{ record }">
              <a-tag size="small" :color="APPROVAL_TYPE_MAP[record.approval_type]?.color || 'gray'">
                {{ APPROVAL_TYPE_MAP[record.approval_type]?.text || record.approval_type }}
              </a-tag>
            </template>
            <template #approval_assignees="{ record }">
              <span v-if="(record.assignee_ids || []).length">{{ approvalAssignees(record) }}</span>
              <span v-else class="assignee-empty">未配置（仅超管可处理）</span>
            </template>
            <template #approval_status="{ record }">
              <a-tag size="small" :color="APPROVAL_STATUS_MAP[record.status]?.color || 'gray'">
                {{ APPROVAL_STATUS_MAP[record.status]?.text || record.status }}
              </a-tag>
            </template>
            <template #requested_by="{ record }">{{ record.requested_by ? userName(record.requested_by) : '系统' }}</template>
            <template #decided_by="{ record }">{{ record.decided_by ? userName(record.decided_by) : '-' }}</template>
            <template #approval_comment="{ record }">{{ record.comment || '-' }}</template>
            <template #decided_at="{ record }">{{ formatTime(record.decided_at) }}</template>
            <template #empty><a-empty description="暂无审批记录" /></template>
          </a-table>
        </a-card>

        <!-- ===== 外部执行记录 ===== -->
        <a-card title="外部执行记录" :bordered="false" class="panel">
          <template v-if="detail.executions.length">
            <div v-for="exec in detail.executions" :key="exec.id" class="exec-card">
              <div class="exec-head">
                <a-space wrap size="small">
                  <a-tag size="small" color="arcoblue">{{ EXECUTION_PROVIDER_MAP[exec.provider] || exec.provider }}</a-tag>
                  <a-tag size="small">{{ ROLLOUT_MODE_MAP[exec.rollout_mode] || exec.rollout_mode }}</a-tag>
                  <a-tag size="small" :color="EXECUTION_STATUS_MAP[exec.status]?.color || 'gray'">
                    {{ EXECUTION_STATUS_MAP[exec.status]?.text || exec.status }}
                  </a-tag>
                  <span class="mono-text">{{ exec.external_ref }}</span>
                  <a-tag v-if="exec.gray_percent !== null" size="small" color="cyan">灰度 {{ exec.gray_percent }}%</a-tag>
                </a-space>
                <a-link v-if="exec.external_url" :href="exec.external_url" target="_blank">流水线链接</a-link>
              </div>
              <div class="exec-meta">
                <span>登记：{{ formatTime(exec.created_at) }}</span>
                <span>开始：{{ formatTime(exec.started_at) }}</span>
                <span>结束：{{ formatTime(exec.finished_at) }}</span>
              </div>
              <div v-if="exec.summary" class="exec-summary">{{ exec.summary }}</div>
              <div v-if="metadataTags(exec.metadata).length" class="exec-meta">
                <a-tag v-for="m in metadataTags(exec.metadata)" :key="m" size="small" color="gray">{{ m }}</a-tag>
              </div>
              <a-table
                v-if="exec.events.length"
                :data="exec.events"
                :columns="execEventColumns"
                :pagination="false"
                size="mini"
                row-key="id"
                class="exec-events"
              >
                <template #exec_event_status="{ record }">
                  <a-tag size="small" :color="EXECUTION_STATUS_MAP[record.status]?.color || 'gray'">
                    {{ EXECUTION_STATUS_MAP[record.status]?.text || record.status }}
                  </a-tag>
                </template>
                <template #exec_event_gray="{ record }">{{ record.gray_percent !== null ? `${record.gray_percent}%` : '-' }}</template>
                <template #exec_event_summary="{ record }">{{ record.summary || '-' }}</template>
                <template #exec_event_report="{ record }">
                  <a-link v-if="record.report_url" :href="record.report_url" target="_blank">报告</a-link>
                  <span v-else>-</span>
                </template>
                <template #exec_event_time="{ record }">{{ formatTime(record.created_at) }}</template>
              </a-table>
            </div>
          </template>
          <a-empty v-else description="暂无外部执行记录（由外部 CI/CD 流水线回调登记）" />
        </a-card>

        <!-- ===== AI 分析 ===== -->
        <a-card title="AI 分析建议" :bordered="false" class="panel">
          <template v-if="detail.analyses.length">
            <div v-for="a in detail.analyses" :key="a.id" class="analysis-card">
              <div class="analysis-head">
                <a-space wrap size="small">
                  <a-tag size="small" color="purple">{{ ANALYSIS_TYPE_MAP[a.analysis_type] || a.analysis_type }}</a-tag>
                  <a-tag size="small" :color="ANALYSIS_STATUS_MAP[a.status]?.color || 'gray'">
                    {{ ANALYSIS_STATUS_MAP[a.status]?.text || a.status }}
                  </a-tag>
                  <span v-if="a.model_name" class="muted-text">模型：{{ a.model_name }}</span>
                  <span v-if="a.prompt_version" class="muted-text">Prompt：{{ a.prompt_version }}</span>
                  <span class="muted-text">{{ formatTime(a.created_at) }}</span>
                </a-space>
              </div>
              <ChangeAnalysisMessage v-if="a.message" :message="a.message" class="analysis-md" />
              <pre v-if="hasAnalysisResult(a)" class="code-pre">{{ prettyJson(analysisResultRest(a)) }}</pre>
              <div v-if="a.error_message" class="text-del">失败原因：{{ a.error_message }}</div>
              <div class="ai-note">AI 结果仅作建议，不会自动修改状态/审批/门禁，候选对象需人工确认后才生效。</div>
            </div>
          </template>
          <a-empty v-else description="暂无 AI 分析记录（外部 Agent 回写后展示）" />
        </a-card>

        <!-- ===== 关联工单 ===== -->
        <a-card title="关联工单" :bordered="false" class="panel">
          <a-table :data="detail.ticket_links" :columns="linkColumns" :pagination="false" size="small" row-key="id">
            <template #ticket_id="{ record }">
              <a-link @click="goTicket(record.ticket_id)">工单 #{{ record.ticket_id }}</a-link>
            </template>
            <template #relation_type="{ record }">{{ TICKET_LINK_RELATION_MAP[record.relation_type] || record.relation_type }}</template>
            <template #link_time="{ record }">{{ formatTime(record.created_at) }}</template>
            <template #empty><a-empty description="暂无关联工单" /></template>
          </a-table>
        </a-card>

        <!-- ===== 事件时间线 ===== -->
        <a-card title="事件时间线" :bordered="false" class="panel">
          <a-timeline v-if="detail.events.length" class="timeline">
            <a-timeline-item v-for="ev in detail.events" :key="ev.id">
              <div class="ev-line">
                <span class="ev-time">{{ formatTime(ev.created_at) }}</span>
                <span class="ev-actor">{{ actorText(ev) }}</span>
                <span class="ev-action">{{ EVENT_ACTION_MAP[ev.action] || ev.action }}</span>
                <a-tag v-if="ev.from_status || ev.to_status" size="small">
                  {{ statusText(ev.from_status) }} → {{ statusText(ev.to_status) }}
                </a-tag>
              </div>
              <div v-if="payloadText(ev)" class="ev-payload">{{ payloadText(ev) }}</div>
            </a-timeline-item>
          </a-timeline>
          <a-empty v-else description="暂无事件记录" />
        </a-card>
      </div>
    </a-spin>

    <!-- 手工添加影响对象 -->
    <a-modal
      v-model:visible="addTargetVisible"
      title="手工添加影响对象"
      :width="480"
      :ok-loading="addTargetSaving"
      unmount-on-close
      @ok="handleAddTarget"
      @cancel="addTargetVisible = false"
    >
      <a-form :model="addTargetForm" layout="vertical">
        <a-form-item label="对象类型" required>
          <a-radio-group v-model="addTargetForm.target_type" @change="onTargetTypeChange">
            <a-radio value="business_app">业务应用</a-radio>
            <a-radio value="resource">资源</a-radio>
          </a-radio-group>
        </a-form-item>
        <a-form-item v-if="addTargetForm.target_type === 'business_app'" label="业务应用" required>
          <a-select v-model="addTargetForm.target_id" placeholder="选择 CMDB 业务应用" allow-clear show-search :filter-option="filterAddAppOption">
            <a-option v-for="a in appOptions" :key="a.id" :value="a.id">{{ a.name }}（{{ a.app_code }}）</a-option>
          </a-select>
        </a-form-item>
        <a-form-item v-else label="资源" required>
          <a-select
            v-model="addTargetForm.target_id"
            placeholder="按名称 / IP 搜索并选择 CMDB 资源"
            allow-clear
            show-search
            :filter-option="false"
            :loading="dlgResourceSearching"
            @search="onDlgResourceSearch"
          >
            <a-option v-for="r in dlgResourceOptions" :key="r.id" :value="r.id">
              {{ r.name }}<span v-if="r.provider_id" class="muted-text">（{{ r.provider_id }}）</span>
            </a-option>
          </a-select>
        </a-form-item>
        <p class="modal-hint">手工添加的对象立即标记为「已确认 / 人工确认」，会参与分级、预算与门禁。</p>
      </a-form>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Message } from '@arco-design/web-vue'
import { IconLeft, IconPlus, IconRefresh } from '@arco-design/web-vue/es/icon'
import * as changeApi from '../../api/change'
import {
  ANALYSIS_STATUS_MAP,
  ANALYSIS_TYPE_MAP,
  APPROVAL_STATUS_MAP,
  APPROVAL_TYPE_MAP,
  CHANGE_CANCELABLE_STATUSES,
  CHANGE_FILE_KIND_MAP,
  CHANGE_FIX_KIND_MAP,
  CHANGE_RISK_MAP,
  CHANGE_RULE_MAP,
  CHANGE_SOURCE_MAP,
  CHANGE_STATUS_MAP,
  CHANGE_TYPE_MAP,
  EVENT_ACTION_MAP,
  EXECUTION_PROVIDER_MAP,
  EXECUTION_STATUS_MAP,
  GATE_DECISION_TYPE_MAP,
  IMPACT_CONFIDENCE_MAP,
  IMPACT_SOURCE_MAP,
  IMPACT_STATUS_MAP,
  ROLLOUT_MODE_MAP,
  TICKET_LINK_RELATION_MAP,
  VERIFY_STAGE_MAP,
  VERIFY_STAGE_STATUS_MAP,
} from '../../api/change'
import type {
  IBudgetSnapshotApp,
  IChangeAnalysis,
  IChangeApproval,
  IChangeDetail,
  IChangeEvent,
  IImpactTarget,
  IImpactTargetAdd,
} from '../../api/change'
import { getApps } from '../../api/app'
import type { IBusinessApp } from '../../api/app'
import { getResourceDetail, getResourceOptions } from '../../api/cmdb'
import type { IResourceOption } from '../../api/cmdb'
import { useUserStore } from '../../stores/user'
import { useUserNames } from '../../composables/useUserNames'
import PageError from '../../components/PageError.vue'
import ChangeAnalysisMessage from './components/ChangeAnalysisMessage.vue'

const route = useRoute()
const router = useRouter()
const userStore = useUserStore()
const { userName, ensureUserNames } = useUserNames()

const changeId = computed(() => Number(route.params.id))

const loading = ref(false)
const loadError = ref(false)
const detail = ref<IChangeDetail | null>(null)
const acting = ref('')

// ---------- 名称映射 ----------
const appOptions = ref<IBusinessApp[]>([])
const appsLoaded = ref(false)
const resourceNameMap = ref<Record<number, string>>({})
const missingResourceIds = ref<Set<number>>(new Set())

function appName(id: number): string {
  const app = appOptions.value.find(a => a.id === id)
  return app ? `${app.name}（${app.app_code}）` : `应用 #${id}`
}

function isCriticalApp(id: number): boolean {
  const app = appOptions.value.find(a => a.id === id)
  const labels: Record<string, unknown> | null | undefined = app?.labels
  const raw = labels?.critical
  if (typeof raw === 'boolean') return raw
  if (typeof raw === 'string') return raw.trim().toLowerCase() === 'true'
  return false
}

function resourceName(id: number): string {
  return resourceNameMap.value[id] || `资源 #${id}`
}

function resourceExists(id: number): boolean {
  return !!resourceNameMap.value[id] && !missingResourceIds.value.has(id)
}

function goResource(id: number) {
  router.push({ name: 'ResourceDetail', params: { id: String(id) } })
}

async function ensureApps() {
  if (appsLoaded.value) return
  try {
    appOptions.value = (await getApps({ page: 1, page_size: 100 })).data.items
    appsLoaded.value = true
  } catch { /* 应用名映射失败按 #id 降级展示 */ }
}

async function ensureResourceNames(targets: IImpactTarget[]) {
  const ids = [...new Set(
    targets.filter(t => t.target_type === 'resource').map(t => t.target_id),
  )].filter(id => !(id in resourceNameMap.value))
  if (!ids.length) return
  await Promise.all(ids.map(async (id) => {
    try {
      const res = await getResourceDetail(id, { silentError: true })
      resourceNameMap.value[id] = res.data.name
    } catch {
      missingResourceIds.value.add(id)
    }
  }))
}

async function ensureAllUserNames() {
  const d = detail.value
  if (!d) return
  const ids: Array<number | null | undefined> = [d.creator_id]
  for (const a of d.approvals) {
    ids.push(a.requested_by, a.decided_by)
    for (const uid of a.assignee_ids || []) ids.push(uid)
  }
  for (const ev of d.events) ids.push(ev.actor_id)
  for (const t of d.impact_targets) ids.push(t.confirmed_by)
  await ensureUserNames(ids)
}

// ---------- 权限与状态操作 ----------
const canUpdate = computed(() => userStore.hasPermission('change:update'))
const canCancel = computed(() => {
  const d = detail.value
  if (!d) return false
  if (!userStore.hasPermission('change:cancel')) return false
  if (!CHANGE_CANCELABLE_STATUSES.includes(d.status)) return false
  return d.creator_id === userStore.currentUser?.id || userStore.hasPermission('change:manage')
})
const canRecheck = computed(() => {
  const d = detail.value
  if (!d) return false
  return userStore.hasPermission('change:operate') && ['pending_gate', 'frozen', 'queued'].includes(d.status)
})
const canUnfreeze = computed(() => {
  const d = detail.value
  return !!d && canUpdate.value && d.status === 'frozen'
})
const canPriorityJump = computed(() => {
  const d = detail.value
  return !!d && canUpdate.value && d.status === 'queued' && d.high_priority
})
// 待确认阶段：可同步文件差异，并确认提交进入分级/门禁
const canSyncDiff = computed(() => {
  const d = detail.value
  return !!d && canUpdate.value && ['collecting', 'pending_confirmation'].includes(d.status)
})
const canConfirm = computed(() => {
  const d = detail.value
  return !!d && canUpdate.value && d.status === 'pending_confirmation'
})

async function fetchDetail() {
  loading.value = true
  loadError.value = false
  try {
    const res = await changeApi.getChangeDetail(changeId.value)
    detail.value = res.data
    await Promise.all([
      ensureAllUserNames(),
      ensureApps(),
      ensureResourceNames(res.data.impact_targets),
    ])
  } catch {
    loadError.value = true
  } finally {
    loading.value = false
  }
}

async function handleCancel() {
  acting.value = 'cancel'
  try {
    await changeApi.cancelChange(changeId.value)
    Message.success('变更已取消')
    await fetchDetail()
  } catch { /* 拦截器已提示 */ } finally { acting.value = '' }
}

async function handleRecheck() {
  acting.value = 'recheck'
  try {
    await changeApi.recheckChange(changeId.value)
    Message.success('已重新执行门禁裁决')
    await fetchDetail()
  } catch { /* 拦截器已提示 */ } finally { acting.value = '' }
}

async function handleSyncDiff() {
  acting.value = 'sync'
  try {
    const res = await changeApi.syncChangeDiff(changeId.value)
    const sourceLabel = res.data.source === 'git_diff_service' ? 'Git Diff 服务' : 'CI 上报'
    Message.success(`已同步 ${res.data.file_count} 个文件变更（来源：${sourceLabel}）`)
    await fetchDetail()
  } catch { /* 拦截器已提示（未配置 diff 服务且 CI 未上报等） */ } finally { acting.value = '' }
}

async function handleConfirm() {
  acting.value = 'confirm'
  try {
    await changeApi.confirmChange(changeId.value)
    Message.success('已确认，已重新分级并进入后续流程')
    await fetchDetail()
  } catch { /* 拦截器已提示（未确认影响对象等） */ } finally { acting.value = '' }
}

async function handleUnfreeze() {
  acting.value = 'unfreeze'
  try {
    await changeApi.createUnfreezeRequest(changeId.value)
    Message.success('已发起解冻特批申请，等待具备 change:unfreeze 权限的用户审批')
    await fetchDetail()
  } catch { /* 拦截器已提示 */ } finally { acting.value = '' }
}

async function handlePriorityJump() {
  acting.value = 'jump'
  try {
    await changeApi.createPriorityJumpRequest(changeId.value)
    Message.success('已申请插队，等待具备 change:priority_jump 权限的用户审批')
    await fetchDetail()
  } catch { /* 拦截器已提示 */ } finally { acting.value = '' }
}

// ---------- 影响对象 ----------
const targetColumns = [
  { title: '类型', slotName: 'target_type', width: 84 },
  { title: '目标', slotName: 'target', width: 190 },
  { title: '来源', slotName: 'source', width: 130 },
  { title: '状态', slotName: 'status', width: 82 },
  { title: '置信度', slotName: 'confidence', width: 80 },
  { title: '证据', slotName: 'evidence', ellipsis: true, tooltip: true },
  { title: '确认人', slotName: 'confirmed', width: 120 },
  { title: '操作', slotName: 'target_actions', width: 110 },
]

const suggestedCount = computed(() => (detail.value?.impact_targets || []).filter(t => t.status === 'suggested').length)
const suggestedCriticalCount = computed(() => (detail.value?.impact_targets || [])
  .filter(t => t.status === 'suggested' && t.target_type === 'business_app' && isCriticalApp(t.target_id)).length)

function approvalAssignees(record: IChangeApproval): string {
  return (record.assignee_ids || []).map(id => userName(id)).join('、')
}

// AI 分析 result 剔重展示：message 已在 Markdown 区块渲染，不再重复输出在 JSON 中
function analysisResultRest(a: IChangeAnalysis): Record<string, unknown> {
  const rest: Record<string, unknown> = { ...(a.result || {}) }
  delete rest.message
  return rest
}

function hasAnalysisResult(a: IChangeAnalysis): boolean {
  return Object.keys(analysisResultRest(a)).length > 0
}

function evidenceText(evidence: Record<string, unknown>): string {
  if (!evidence || !Object.keys(evidence).length) return ''
  try { return JSON.stringify(evidence) } catch { return '' }
}

async function patchTarget(target: IImpactTarget, status: 'confirmed' | 'rejected') {
  try {
    await changeApi.patchImpactTarget(changeId.value, target.id, { status })
    Message.success(status === 'confirmed' ? '已确认该影响对象' : '已拒绝该影响对象')
    await fetchDetail()
  } catch { /* 拦截器已提示 */ }
}

async function handleResolveImpacts() {
  acting.value = 'resolve'
  try {
    await changeApi.resolveImpacts(changeId.value)
    Message.success('已重新解析影响对象')
    await fetchDetail()
  } catch { /* 拦截器已提示 */ } finally { acting.value = '' }
}

const addTargetVisible = ref(false)
const addTargetSaving = ref(false)
const addTargetForm = reactive<{
  target_type: 'business_app' | 'resource'
  target_id: number | undefined
}>({ target_type: 'business_app', target_id: undefined })

const dlgResourceOptions = ref<IResourceOption[]>([])
const dlgResourceSearching = ref(false)

function filterAddAppOption(input: string, option: { value?: unknown }): boolean {
  const app = appOptions.value.find(a => a.id === option.value)
  if (!app) return false
  const kw = input.trim().toLowerCase()
  return app.name.toLowerCase().includes(kw) || app.app_code.toLowerCase().includes(kw)
}

function openAddTarget() {
  addTargetForm.target_type = 'business_app'
  addTargetForm.target_id = undefined
  dlgResourceOptions.value = []
  addTargetVisible.value = true
}

function onTargetTypeChange() {
  addTargetForm.target_id = undefined
}

async function onDlgResourceSearch(keyword: string) {
  dlgResourceSearching.value = true
  try {
    const res = await getResourceOptions({ keyword: keyword || undefined, limit: 50 }, { silentError: true })
    dlgResourceOptions.value = res.data
  } catch { /* 搜索失败保留已有选项 */ } finally {
    dlgResourceSearching.value = false
  }
}

async function handleAddTarget() {
  if (!addTargetForm.target_id) {
    Message.warning('请选择目标对象')
    return
  }
  addTargetSaving.value = true
  try {
    const payload: IImpactTargetAdd = {
      target_type: addTargetForm.target_type,
      target_id: addTargetForm.target_id,
    }
    await changeApi.addImpactTarget(changeId.value, payload)
    Message.success('已添加影响对象')
    addTargetVisible.value = false
    await fetchDetail()
  } catch { /* 拦截器已提示 */ } finally {
    addTargetSaving.value = false
  }
}

// ---------- 分级 / 门禁快照 ----------
const grading = computed(() => detail.value?.grading_snapshot || {})
const hasGrading = computed(() => Object.keys(grading.value).length > 0)
const gradingThreshold = computed(() => {
  const threshold = grading.value.threshold
  if (!threshold) return ''
  const v = threshold.line_upgrade_threshold
  return typeof v === 'number' ? `${v} 行` : ''
})

const gateBudgetApps = computed<IBudgetSnapshotApp[]>(() => {
  const snap = detail.value?.latest_gate_decision?.budget_snapshot
  if (!snap) return []
  const raw = snap.apps
  return Array.isArray(raw) ? (raw as IBudgetSnapshotApp[]) : []
})

const gateWorstPercent = computed<number | null>(() => {
  const snap = detail.value?.latest_gate_decision?.budget_snapshot
  if (!snap) return null
  const raw = snap.worst_remaining_ratio
  return typeof raw === 'number' ? raw * 100 : null
})

const worstPercentClass = computed(() => {
  const p = gateWorstPercent.value ?? 100
  if (p < 20) return 'text-del'
  if (p < 50) return 'text-warn'
  return 'text-add'
})

const gateSnapshotError = computed(() => {
  const snap = detail.value?.latest_gate_decision?.budget_snapshot
  const err = snap?.error
  return typeof err === 'string' ? err : ''
})

const budgetColumns = [
  { title: '业务应用', slotName: 'budget_app' },
  { title: 'SLO 目标', slotName: 'budget_target', width: 96 },
  { title: '允许不可用', slotName: 'budget_allowed', width: 104 },
  { title: '已消耗', slotName: 'budget_consumed', width: 96 },
  { title: '剩余', slotName: 'budget_remaining', width: 170 },
  { title: '最近故障', slotName: 'budget_incident', width: 140 },
  { title: '连续失败', slotName: 'budget_failed', width: 80 },
]

function formatMins(v: number | null | undefined): string {
  if (v === null || v === undefined) return '-'
  return `${v.toFixed(1)} 分钟`
}

// ---------- 表格列定义 ----------
const fileColumns = [
  { title: '文件路径', slotName: 'file_path' },
  { title: '类型', slotName: 'file_kind', width: 100 },
  { title: '新增', slotName: 'additions', width: 80 },
  { title: '删除', slotName: 'deletions', width: 80 },
]

const stageColumns = [
  { title: '阶段', slotName: 'stage', width: 150 },
  { title: '必需', slotName: 'required', width: 76 },
  { title: '状态', slotName: 'stage_status', width: 92 },
  { title: '摘要', slotName: 'summary', ellipsis: true, tooltip: true },
  { title: '报告', slotName: 'report_url', width: 86 },
  { title: '开始 / 结束', slotName: 'stage_time', width: 160 },
]

const approvalColumns = [
  { title: '类型', slotName: 'approval_type', width: 130 },
  { title: '指定审批人', slotName: 'approval_assignees', width: 180 },
  { title: '状态', slotName: 'approval_status', width: 86 },
  { title: '发起人', slotName: 'requested_by', width: 100 },
  { title: '决策人', slotName: 'decided_by', width: 100 },
  { title: '审批意见', slotName: 'approval_comment', ellipsis: true, tooltip: true },
  { title: '决策时间', slotName: 'decided_at', width: 140 },
]

const execEventColumns = [
  { title: '状态', slotName: 'exec_event_status', width: 86 },
  { title: '灰度', slotName: 'exec_event_gray', width: 70 },
  { title: '摘要', slotName: 'exec_event_summary', ellipsis: true, tooltip: true },
  { title: '报告', slotName: 'exec_event_report', width: 70 },
  { title: '上报时间', slotName: 'exec_event_time', width: 140 },
]

const linkColumns = [
  { title: '工单', slotName: 'ticket_id', width: 140 },
  { title: '关联类型', slotName: 'relation_type', width: 140 },
  { title: '关联时间', slotName: 'link_time', width: 160 },
]

// ---------- 格式化工具 ----------
function formatTime(t: string | null): string {
  if (!t) return '-'
  return new Date(t).toLocaleString('zh-CN', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  })
}

function prettyJson(v: unknown): string {
  try { return JSON.stringify(v, null, 2) } catch { return String(v) }
}

function statusText(s: string | null): string {
  if (!s) return '-'
  return CHANGE_STATUS_MAP[s]?.text || s
}

function actorText(ev: IChangeEvent): string {
  if (ev.actor_type === 'user') return userName(ev.actor_id)
  if (ev.actor_type === 'ci') return 'CI 流水线'
  return '系统'
}

function payloadText(ev: IChangeEvent): string {
  const payload = ev.payload || {}
  if (!Object.keys(payload).length) return ''
  if (typeof payload.reason === 'string' && payload.reason) return payload.reason
  try {
    const text = JSON.stringify(payload)
    return text.length > 160 ? `${text.slice(0, 160)}…` : text
  } catch {
    return ''
  }
}

function metadataTags(metadata: Record<string, unknown>): string[] {
  if (!metadata) return []
  return Object.entries(metadata).map(([k, v]) => {
    const text = typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v)
    return `${k}: ${text}`
  })
}

function goTicket(ticketId: number) {
  router.push({ name: 'TicketList', params: { id: String(ticketId) } })
}

function goBack() {
  router.push({ name: 'ChangeList' })
}

onMounted(fetchDetail)
</script>

<style scoped lang="scss">
@use '../../assets/styles/variables' as *;

.change-detail { width: 100%; }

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
  flex-wrap: wrap;
}

.edit-bar-title {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
  flex-wrap: wrap;
  min-width: 0;
  font-size: $font-size-lg;
  font-weight: 600;
  color: $text-primary;

  .title-text {
    max-width: 360px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.detail-body { display: flex; flex-direction: column; gap: $spacing-md; }

.panel {
  background: $bg-card;
  border: 1px solid $border-color-light;
}

.mono-text { font-family: $font-mono; font-size: $font-size-sm; }
.row-sub { font-size: $font-size-xs; color: $text-hint; }
.break-text { word-break: break-all; font-size: $font-size-sm; }
.pre-text { white-space: pre-wrap; word-break: break-word; font-size: $font-size-sm; color: $text-body; }
.muted-label { font-size: $font-size-xs; color: $text-hint; margin-right: $spacing-sm; }
.muted-text { font-size: $font-size-xs; color: $text-hint; }

.desc {
  :deep(.arco-descriptions-item-label) { color: $text-hint; }
  :deep(.arco-descriptions-item-value) { color: $text-body; }
}

.code-pre {
  margin: 0;
  padding: $spacing-sm;
  font-family: $font-mono;
  font-size: $font-size-xs;
  color: $text-body;
  background: rgba(22, 119, 255, 0.04);
  border: 1px solid $border-color-light;
  border-radius: $radius-sm;
  white-space: pre-wrap;
  word-break: break-all;
  max-height: 260px;
  overflow: auto;
}

.block-alert { margin-bottom: $spacing-sm; }

.grading-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: $spacing-sm;
  margin-bottom: $spacing-sm;
}

.grading-threshold { font-size: $font-size-xs; color: $text-hint; }
.reason-list { margin: 0 0 $spacing-sm; padding-left: 18px; font-size: $font-size-sm; color: $text-body; line-height: 1.8; }
.trigger-line { display: flex; align-items: center; flex-wrap: wrap; gap: $spacing-xs; }

.section-sub-title {
  margin: $spacing-md 0 $spacing-sm;
  font-size: $font-size-sm;
  font-weight: 600;
  color: $text-primary;
}

.evidence-text {
  display: inline-block;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: $font-mono;
  font-size: $font-size-xs;
  color: $text-hint;
  vertical-align: bottom;
}

.text-add { color: $color-success; font-weight: 600; }
.text-del { color: $color-danger; }
.text-warn { color: $color-warning; }
.assignee-empty { font-size: $font-size-xs; color: $color-danger; }

.budget-progress {
  display: inline-block;
  width: 80px;
  margin-right: 6px;
  vertical-align: middle;
}

.exec-card,
.analysis-card {
  padding: $spacing-sm $spacing-md;
  border: 1px solid $border-color-light;
  border-radius: $radius-md;
  background: rgba(22, 119, 255, 0.02);
}

.exec-card + .exec-card,
.analysis-card + .analysis-card { margin-top: $spacing-sm; }

.exec-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-sm;
  flex-wrap: wrap;
}

.exec-meta {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-sm;
  margin-top: $spacing-xs;
  font-size: $font-size-xs;
  color: $text-hint;
}

.exec-summary { margin-top: $spacing-xs; font-size: $font-size-sm; color: $text-body; }
.exec-events { margin-top: $spacing-sm; }

.analysis-head { margin-bottom: $spacing-xs; }
.analysis-md { margin-bottom: $spacing-xs; }
.ai-note { margin-top: $spacing-xs; font-size: $font-size-xs; color: $text-hint; }

.timeline {
  padding-top: $spacing-xs;

  .ev-line {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: $spacing-sm;
  }

  .ev-time { font-size: $font-size-xs; color: $text-hint; }
  .ev-actor { font-weight: 600; color: $text-primary; font-size: $font-size-sm; }
  .ev-action { color: $text-body; font-size: $font-size-sm; }
  .ev-payload {
    margin-top: 2px;
    font-size: $font-size-xs;
    color: $text-hint;
    word-break: break-all;
  }
}

.modal-hint { margin: 0; font-size: $font-size-xs; color: $text-hint; }
</style>
