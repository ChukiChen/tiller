# 任务状态文件、类型环节矩阵与统计命令设计

## 1. 设计目标与轻量边界

以最小模块增量将任务状态纯分离至易读 `.tiller/task/<id>/state.json`，用一张声明式配置表驱动全部 11 种任务类型的环节级门禁，并提供只读 `tiller stats`。严格遵守“不恢复重型阶段引擎、不新增阶段流转命令、不新增默认人工节点、保持零运行时依赖与版本 `0.5.0`”的约束。

## 2. 纯分离存储：`task.md` 与 `state.json`

- **`.tiller/task/<id>/task.md`（纯人读文档）**：只渲染 `# <标题>`、`## 需求` 与可选 `## 设计`；彻底移除 `<!-- tiller-task:v1 ... -->`、`<!-- tiller-confirm:v1 ... -->`、`<!-- tiller-verify:v1 ... -->` 注释元数据以及 `## 确认`、`## 验证`、`## 评审`、`## 关闭`、`## 自检` 段。需求与设计定稿后，`confirm`/`verify`/`review`/`accept`/`reopen`/`plan attach` 均只更新 `state.json`，不再修改 `task.md`。
- **`.tiller/task/<id>/state.json`（唯一结构化事实源，`version: 2`）**：2 空格缩进、按人读顺序排布：
  1. 顶层元信息与快照阶段：`version`、`id`、`title`、`type`、`size`、`stage`、`stageReason`、`createdAt`、`updatedAt`、`base`、`scope`、`format` 及可选 `plan`/`item`/`slug`/`summary`/`requirementFile`；
  2. 环节验收矩阵 `stages[]`：每项含 `id`、`name`、`required`、`status`（`pending`/`in_progress`/`passed`/`failed`/`invalidated`/`skipped`）、`attempts`、`updatedAt`、`completedAt`、`summary`、`evidence`；
  3. 底层明细：`confirmations`、`verifications`、`review`、`closures`。
- **不兼容旧注释格式**：`readTask` 要求 `state.json` 与 `task.md` 同时存在；仅有旧 `task.md` 无 `state.json` 时抛出 `LEGACY_TASK_UNSUPPORTED`；列表扫描（`discoverTaskIds`/`resume`/`stats`/`doctor`/`plan status`）以 `state.json` 为准并静默跳过历史无 `state.json` 目录。`preExisting` 仍只存 `.tiller/local/<id>/pre-existing.json`。
- **worktree / 恢复 / 提交覆盖双文件**：`resolveTaskCheckout`、`commitTaskRecords`、`syncTaskRecordsToWorktrees`、`preserveTaskRecovery`、`proveTaskMerged` 与 `uncommittedTaskRecords` 统一覆盖 `.tiller/task/<id>/` 下的 `task.md` 与 `state.json`。

## 3. 声明式 11 类任务环节矩阵（`src/flow-stages.ts`）

- 定义 7 个标准环节原语：`requirements`、`design`、`cases`、`baseline-fail`、`verify`、`review`、`acceptance`。
- 以静态配置表 `STAGE_BLUEPRINTS[type][size]` 在 `start` 时实例化并冻结 `stages[]`：
  - `feature`/`improvement`（`standard`）：必需 `requirements`/`design`/`cases`/`verify`/`acceptance`，可选 `review`；`small` 省去 `design`。
  - `bugfix`（`standard`/`small`）：同上并新增必需 `baseline-fail`。
  - `migration`（`standard`）：必需 `requirements`/`design`/`cases`/`verify`/`review`/`acceptance`；`small` 必需 `requirements`/`cases`/`verify`/`acceptance`，可选 `review`。
  - `operations`（`standard`）：必需 `requirements`/`design`/`verify`/`acceptance`，可选 `cases`/`review`；`small` 必需 `requirements`/`verify`/`acceptance`，可选 `review`。
  - `validation`（全部）：必需 `requirements`/`cases`/`verify`/`acceptance`，可选 `review`。
  - `review`（全部）：必需 `requirements`/`review`/`acceptance`。
  - `requirements`/`documentation`（全部）：必需 `requirements`/`acceptance`，可选 `review`。
  - `analysis`（全部）：必需 `requirements`/`acceptance`，可选 `design`/`review`。
  - `research`（全部）：必需 `requirements`/`acceptance`，可选 `verify`/`review`。
- 门禁与防伪校验统一读 `task.stages`：
  - 写操作同步刷新 `stages` 摘要、`attempts`、`stage`、`stageReason` 与 `updatedAt`；
  - `check`/`resume` 只读实时重算 `requirementsSubject`、`designSubject`、`deliverySubject`（纳入 `review` 阻塞状态）及代码树摘要，发现正文或代码漂移时返回 `invalidated` 与阻塞项，绝不盲信静态 `passed`；
  - `verify` 仅在 `cases` 为必需环节时强制 AC→CASE 绑定，`operations` 可直接凭 `--test` 私有报告核实，6 类非代码任务不强求单元测试；
  - `review` 为必需时未执行则阻断 `check`/`accept`；无论必需或可选，一旦存在未解决阻塞项即阻断 `check`/`accept`。

## 4. `tiller stats` 与 `tiller resume`

- 新增只读模块 `src/stats.ts`，由 `src/cli.ts` 动态懒加载。
- 扫描主仓与活跃 worktree 的 `state.json`，记录跳过的历史目录数 `skippedLegacy`；支持 `--type`、`--size`、`--stage`（支持中文阶段名与环节 ID）、`--since`、`--until`（`YYYY-MM-DD`，按 `createdAt` 过滤）、`--json`、`--path`。
- 输出 `total`、`matched`、`skippedLegacy`、`byType`、`bySize`、`byStage`、`stageHealth`（每环节总数、各状态计数、一次通过率 `firstPassRate`、平均次数 `avgAttempts`）与 `tasks` 摘要列表。
- `tiller resume [id]` 输出直接包含当前实时计算后的 `stages` 环节状态列表，供 AI 续接消费。

## 5. 失败处理与风险缓解

- **损坏或旧格式记录**：`state.json` 缺失返回 `LEGACY_TASK_UNSUPPORTED`，JSON 或字段校验失败返回 `INVALID_FLOW_TASK`，不静默降级或覆盖文件。
- **写入原子性**：`start` 同时写入 `task.md` 与 `state.json`（任一失败回滚 worktree 与目录）；`writeTaskState` 复用 `applyChanges` 原子替换并仅刷新已有副本的兄弟 worktree，不在 primary 新建未跟踪种子。
- **文档与测试面风险**：删除注释格式会影响既有大量直接断言 `task.md` 注释的测试，统一更新测试断言至 `state.json` 契约，不削弱任何校验强度；同步受管资源并保证必读文档维持在 7000–8000 字符预算内。
