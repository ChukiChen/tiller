# 任务状态文件、类型环节矩阵与统计命令

<!-- tiller-task:v1 {"version":1,"id":"20261129-task-state-stats","type":"feature","size":"standard","created":"2026-11-29T04:13:09.279Z","base":"72236b635d8c77c65db7bc705b7c1c2367f24940","scope":["src","test","resources","scripts",".tiller/specs",".tiller/cases",".tiller/rules",".tiller/context",".tiller/usage.md",".tiller/index.md",".tiller/project.json","AGENTS.md",".tiller/task"],"format":"structured","slug":"task-state-stats","summary":"纯分离 state.json、11类声明式环节矩阵与 stats 统计"} -->

## 需求

### 使用场景

开发者与 AI 使用 `tiller` 推进不同类型任务时，需要任务记录既方便人读，又能通过格式化 JSON 支撑任务续接与跨任务统计；同时，11 种任务类型应按各自必需环节执行门禁，非代码任务不再被硬绑到单元测试，且整体继续保持轻量。

### 目标

需求来源：`.tiller/specs/modules/workflow/task-state-stats.md`

- 将任务记录纯分离为纯人读 `task.md`（仅需求与设计）与格式化易读 `state.json`（唯一结构化事实源），彻底移除 HTML 注释元数据，不兼容旧注释格式。
- 在创建任务时按 11 种任务类型与 `small`/`standard` 规模的声明式配置表冻结 `stages` 环节清单，维护环节级验收状态与返工次数，同时继续实时校验正文与代码树摘要防伪。
- 全部 11 种任务类型按各自必需环节流转，不恢复重型阶段引擎或增加额外默认人工节点。
- 提供 `tiller stats` 统计命令，并让 `resume`、`check`、`doctor`、`pr`、`plan status` 统一消费 `state.json`。

### 业务范围

- 做：任务记录纯分离为 `task.md` 与 `state.json`；11 种任务类型 × 两种规模声明式环节配置表与 7 个标准环节原语；各工作流命令与只读自检切换至 `state.json` 驱动；新增 `tiller stats` 统计命令；同步规格、规则、使用指引、全局用例与回归测试。
- 不做：AI 执行耗时采集与耗时统计；恢复多文件审计目录、全文确认快照、证据包或重型阶段状态机；兼容解析仅含旧 HTML 注释的历史任务；升级包版本或资源契约（保持 `0.5.0`）。
- 假设与待确认：保持零运行时依赖；历史无 `state.json` 目录在列表扫描中静默跳过，显式按旧任务编号操作返回明确错误。

### 关键行为

- `tiller start` 写入纯人读 `task.md`（仅标题、需求与设计，无 HTML 注释及确认/验证/评审/自检段）和易读 `state.json`，按 11 种 `type` × `small/standard` 声明式配置表冻结 `stages` 清单。
- `confirm`、`verify`、`review`、`accept`、`reopen` 仅更新 `state.json`（不改写 `task.md`），维护环节级状态（`pending`/`in_progress`/`passed`/`failed`/`invalidated`/`skipped`）、`attempts`、`completedAt`、`summary` 与防伪 `evidence`；`check`/`resume` 实时校验正文与代码树摘要，变动即标失效。
- 全部 11 种类型按各自必需环节校验：6 类非代码任务不强求单元测试，`bugfix` 显式追踪 `baseline-fail`，`migration`（`standard`）要求 `review` 通过，`operations` 按规模决定是否需要 `design` 与可选 `cases`，不新增阶段切换命令。
- `tiller resume` 与新增 `tiller stats`（支持 `--type`/`--size`/`--stage`/`--since`/`--until`/`--json`）消费 `state.json`，跳过历史无 `state.json` 目录，输出任务总览与环节健康度。

### 异常与边界

- 显式读取无 `state.json` 的历史任务或损坏 JSON 时返回明确错误与指引，不静默回退旧注释解析。
- 列表扫描（`resume`、`stats`、`doctor`、`plan status`）遇到无 `state.json` 的历史目录安静跳过。
- `tiller stats` 收到非法过滤参数（未知类型/规模/阶段或非法日期）时返回参数错误。
- `state.json` 复用既有安全扫描，禁止写入密钥、token、凭据或本机绝对路径；合入后 `close` 仍只清本机不改共享记录。

### 验收条件

- AC-1: tiller start 生成纯人读 task.md（仅含需求与设计正文，无 HTML 注释元数据及确认/验证/评审段）与格式化易读 state.json，并按 11 种任务类型与 small/standard 规模的声明式配置表冻结 stages 环节清单
- AC-2: confirm、verify、review、accept 与 reopen 仅更新 state.json（不改写 task.md），维护环节级状态与返工次数；check 与 resume 实时校验正文与代码树摘要，正文或代码变动时检出环节失效而不盲信静态状态
- AC-3: 全部 11 种任务类型按各自必需环节执行门禁与验收，6 类非代码任务不再强制要求单元测试，bugfix 显式追踪 baseline-fail 环节，migration（standard）要求 review 通过，不引入重型阶段引擎
- AC-4: tiller resume 与新增 tiller stats 基于 state.json 运行，扫描时跳过无 state.json 的历史任务目录，显式指定旧任务编号返回明确错误，stats 支持 --type/--size/--stage/--since/--until/--json 输出任务总览与环节健康度
- AC-5: 同步更新规格、规则、使用指引、全局用例与测试，全量 lint、typecheck、build、npm test 与 test:package 通过，版本保持 0.5.0

## 设计

### 方案

详细模块设计见 `.tiller/specs/modules/workflow/task-state-stats-design.md`。

1. **纯分离任务记录（`src/flow-types.ts`、`src/flow-doc.ts`、`src/project-root.ts`、`src/task-worktrees.ts`、`src/flow-git.ts`、`src/pr.ts`）**：
   - 新增 `TASK_STATE_FILE = 'state.json'` 与 `STATE_VERSION = 2`，移除 `MARKER_PREFIX`、`tiller-confirm:v1`、`tiller-verify:v1` 注释生成与解析。
   - `task.md` 仅渲染 `# <标题>`、`## 需求` 及可选 `## 设计`；`state.json` 以 2 空格缩进按人读顺序保存顶层元信息与当前阶段、`stages[]` 环节验收矩阵，以及 `confirmations`/`verifications`/`review`/`closures` 明细。`preExisting` 仍保留在 `.tiller/local/<id>/pre-existing.json`。
   - `confirm`/`verify`/`review`/`accept`/`reopen`/`plan attach` 只写 `state.json`（`writeTaskState`），绝不改写 `task.md`。
   - `readTask` 同时校验 `state.json` 与 `task.md`；仅有旧 `task.md` 缺 `state.json` 报 `LEGACY_TASK_UNSUPPORTED`；列表扫描（`discoverTaskIds`/`resume`/`stats`/`doctor`/`plan status`）以 `state.json` 为准，静默跳过无 `state.json` 历史目录。
   - `resolveTaskCheckout`、`commitTaskRecords`、`syncTaskRecordsToWorktrees`、`preserveTaskRecovery`、`proveTaskMerged` 与 `uncommittedTaskRecords` 统一覆盖 `.tiller/task/<id>/` 下的 `task.md` 与 `state.json`。
2. **声明式 11 类任务环节矩阵（新增 `src/flow-stages.ts`，改造 `src/flow-check.ts`、`src/flow-verify.ts`、`src/flow.ts`）**：
   - 定义 7 个标准环节原语（`requirements`/`design`/`cases`/`baseline-fail`/`verify`/`review`/`acceptance`）及唯一静态配置表 `STAGE_BLUEPRINTS[type][size]`，`start` 时实例化冻结进 `state.json`。
   - 各环节维护 `status`（`pending`/`in_progress`/`passed`/`failed`/`invalidated`/`skipped`）、`attempts`、`updatedAt`、`completedAt`、`summary`、`evidence`；门禁统一按 `task.stages` 判断必需/可选，取代散落的 `codeType`/`requiresDesign` 硬编码。
   - `check` 与 `resume` 保持只读，实时重算 `task.md` 正文摘要与代码树摘要，检出内容漂移并标出 `invalidated`，绝不盲信静态 `passed`；6 类非代码任务不强求单元测试，`operations` 允许无强制 CASE 直接核实 `--test`，`bugfix` 显式追踪 `baseline-fail`，`migration`（`standard`）要求 `review` 通过。
3. **只读统计命令与续接增强（新增 `src/stats.ts`，扩展 `src/cli.ts`）**：
   - 新增 `tiller stats [--type ...] [--size ...] [--stage ...] [--since YYYY-MM-DD] [--until YYYY-MM-DD] [--json] [--path ...]`，按需动态懒加载，扫描共享任务与活跃 worktree 的 `state.json`，输出 `total`、`matched`、`skippedLegacy`、`byType`、`bySize`、`byStage`、`stageHealth`（含 `firstPassRate` 与 `avgAttempts`）与 `tasks` 摘要。
   - `tiller resume [id]` 直接返回实时核验后的 `stages` 环节状态列表，便于任务续接。
4. **文档、受管资源与用例同步**：
   - 同步更新 `.tiller/specs/design.md`、`.tiller/specs/decisions.md`、`.tiller/specs/modules/workflow/{requirements,design}.md`、`resources/` 与受管副本、`.tiller/project.json` 摘要、全局用例与全量测试，严格保持必读文档字符预算与版本 `0.5.0`。

### 失败处理

- 显式读取无 `state.json` 的历史任务返回 `LEGACY_TASK_UNSUPPORTED`；`state.json` 损坏或字段非法返回 `INVALID_FLOW_TASK`，不静默回退旧注释解析也不覆盖原文件。
- `start` 写入 `task.md` 或 `state.json` 任一步失败时回滚已建 worktree 与任务目录，primary 不留种子；`writeTaskState` 走原子文件写入且只刷新已有记录副本的兄弟 worktree。
- `tiller stats` 收到非法 `--type`/`--size`/`--stage`/`--since`/`--until` 参数返回 `INVALID_ARGUMENT`；列表扫描遇到单个无 `state.json` 历史目录静默计入 `skippedLegacy`，不阻断整体统计。
- `state.json` 与 `task.md` 均执行 `recordSafety` 扫描，发现密钥、token 或本机绝对路径立即阻断写入与自检。

### 取舍

- **纯分离 `state.json` + 去除 `task.md` 底部渲染（放弃单向双写渲染）**：`task.md` 定稿后在 `confirm`/`verify`/`review`/`accept` 期间完全冻结不动，彻底消除双文件 diff 噪点与同步问题；人读状态可直接看易读 `state.json`、`tiller resume`/`check`/`stats` 或 `tiller pr` 五段正文。
- **不兼容旧注释格式（放弃双解析器兼容）**：0.5.0 阶段卸掉历史注释解析包袱，大幅精简 `flow-doc.ts`，列表扫描安全跳过历史目录即可。
- **纯声明式配置表 + 7 个既有原语（放弃重型阶段状态机与阶段命令）**：满足全部 11 种任务类型的差异化门禁与统计需求，同时不新增阶段切换命令或额外默认人工确认节点。
- **本期延后 AI 耗时统计**：先稳固 `state.json` 与环节矩阵地基，后续需要时再独立扩展 `timing` 字段。

### 影响与风险

- 受影响范围覆盖 `src` 核心工作流/交付/自检/CLI、受管文档与摘要、`specs`/`decisions`/`cases` 与大量直接读取 `task.md` 注释的既有测试。
- 主要风险：1) 存量测试大量依赖 `<!-- tiller-task:v1 -->` 与 `task.md` 底部确认/验证文本，需系统性迁移至 `state.json` 契约并保证断言强度不下降；2) `resolveTaskCheckout`/`proveTaskMerged`/`uncommittedTaskRecords`/`syncTaskRecordsToWorktrees` 遗漏 `state.json` 会导致双文件不同步或漏检，通过全量集成/E2E/package smoke 回归缓解；3) 受管文档改动需同步 `resources/`、副本与 `.tiller/project.json` 摘要并守住 7000–8000 字符预算。

### 验证入口

- `npm run lint && npm run typecheck && npm run build`
- `node --test test/task-state-stats.test.mjs test/flow-cli.test.mjs test/flow-hardening.test.mjs test/rules.test.mjs`
- `npm test && npm run test:package`

## 确认

| 部分 | 确认人 | 时间 | 短提交 | 原话 |
| --- | --- | --- | --- | --- |
| 需求 | ChukiChen | 2026-11-29T07:17:16.349Z | 9f7030a9731b | 同意将 scripts/package-smoke.mjs 与 .tiller/project.json 纳入本次任务范围 |
| 设计 | ChukiChen | 2026-11-29T07:17:17.479Z | 45b29dd7c860 | 同意扩展范围以同步打包冒烟清单与受管文件摘要 |

<!-- tiller-confirm:v1 {"gate":"requirements","object":"需求正文（目标、范围与验收条件）","subject":"547628f3548fec0183e1fbd24ebecc6d428f4763211516eb88e784e5437f56fb","commit":"9f7030a9731b61ebc57f47b4aeea0afcea088d51","by":"ChukiChen","quote":"同意将 scripts/package-smoke.mjs 与 .tiller/project.json 纳入本次任务范围","at":"2026-11-29T07:17:16.349Z"} -->
<!-- tiller-confirm:v1 {"gate":"design","object":"设计正文","subject":"c9f7c8d3beabe0a0217b74d87e974d8c5734c26a4a54c7a72da185cecde051b6","commit":"45b29dd7c8607687ee40b6403a09b23b4590d700","by":"ChukiChen","quote":"同意扩展范围以同步打包冒烟清单与受管文件摘要","at":"2026-11-29T07:17:17.479Z"} -->

## 验证

### run-1
<!-- tiller-verify:v1 {"command":"node '\u002d\u002dtest-name-pattern=^CASE-376 start 生成纯人读 task\\.md 与按 11 类任务冻结 stages 的 state\\.json$' \u002d\u002dtest-reporter=./.tiller/local/verify-ZSrRgb/reporter.mjs \u002d\u002dtest-reporter-destination=.tiller/local/verify-ZSrRgb/report.jsonl test/task-state-stats.test.mjs","exitCode":0,"tree":"91292711bd4b4828950fb493ed682aedc77901b145856cd1626476611f22c2d8","commit":"5d731c99e89736d7cad5340600a9293cd1b30f08"} -->
- 条件：AC-1
- 测试：test/task-state-stats.test.mjs::CASE-376 start 生成纯人读 task.md 与按 11 类任务冻结 stages 的 state.json
- 用例：CASE-376
- 结果：passed
- 来源：executed
- 核实：已核实
- 日志：.tiller/local/20261129-task-state-stats/logs/run-1.log
- 提交：5d731c99e897
- 时间：2026-11-29T06:51:11.805Z

### run-2
<!-- tiller-verify:v1 {"command":"node '\u002d\u002dtest-name-pattern=^CASE-377 状态写操作只更新 state\\.json 且 check/resume 实时校验正文与代码防伪$' \u002d\u002dtest-reporter=./.tiller/local/verify-BhCzPb/reporter.mjs \u002d\u002dtest-reporter-destination=.tiller/local/verify-BhCzPb/report.jsonl test/task-state-stats.test.mjs","exitCode":0,"tree":"91292711bd4b4828950fb493ed682aedc77901b145856cd1626476611f22c2d8","commit":"5d731c99e89736d7cad5340600a9293cd1b30f08"} -->
- 条件：AC-2
- 测试：test/task-state-stats.test.mjs::CASE-377 状态写操作只更新 state.json 且 check/resume 实时校验正文与代码防伪
- 用例：CASE-377
- 结果：passed
- 来源：executed
- 核实：已核实
- 日志：.tiller/local/20261129-task-state-stats/logs/run-2.log
- 提交：5d731c99e897
- 时间：2026-11-29T06:51:34.032Z

### run-3
<!-- tiller-verify:v1 {"command":"node '\u002d\u002dtest-name-pattern=^CASE-378 11 种任务类型按各自必需环节执行门禁与验收$' \u002d\u002dtest-reporter=./.tiller/local/verify-9K8l1p/reporter.mjs \u002d\u002dtest-reporter-destination=.tiller/local/verify-9K8l1p/report.jsonl test/task-state-stats.test.mjs","exitCode":0,"tree":"91292711bd4b4828950fb493ed682aedc77901b145856cd1626476611f22c2d8","commit":"5d731c99e89736d7cad5340600a9293cd1b30f08"} -->
- 条件：AC-3
- 测试：test/task-state-stats.test.mjs::CASE-378 11 种任务类型按各自必需环节执行门禁与验收
- 用例：CASE-378
- 结果：passed
- 来源：executed
- 核实：已核实
- 日志：.tiller/local/20261129-task-state-stats/logs/run-3.log
- 提交：5d731c99e897
- 时间：2026-11-29T06:51:46.248Z

### run-4
<!-- tiller-verify:v1 {"command":"node '\u002d\u002dtest-name-pattern=^CASE-380 resume 与 stats 消费 state\\.json、跳过旧目录并支持多维筛选与报错$' \u002d\u002dtest-reporter=./.tiller/local/verify-PwcWI4/reporter.mjs \u002d\u002dtest-reporter-destination=.tiller/local/verify-PwcWI4/report.jsonl test/task-state-stats.test.mjs","exitCode":0,"tree":"91292711bd4b4828950fb493ed682aedc77901b145856cd1626476611f22c2d8","commit":"5d731c99e89736d7cad5340600a9293cd1b30f08"} -->
- 条件：AC-4
- 测试：test/task-state-stats.test.mjs::CASE-380 resume 与 stats 消费 state.json、跳过旧目录并支持多维筛选与报错
- 用例：CASE-380
- 结果：passed
- 来源：executed
- 核实：已核实
- 日志：.tiller/local/20261129-task-state-stats/logs/run-4.log
- 提交：5d731c99e897
- 时间：2026-11-29T06:52:20.613Z

### run-5
<!-- tiller-verify:v1 {"command":"node '\u002d\u002dtest-name-pattern=^CASE-379 文档、受管资源与全量测试契约保持一致且版本维持 0\\.5\\.0$' \u002d\u002dtest-reporter=./.tiller/local/verify-sKmq4s/reporter.mjs \u002d\u002dtest-reporter-destination=.tiller/local/verify-sKmq4s/report.jsonl test/task-state-stats.test.mjs","exitCode":0,"tree":"91292711bd4b4828950fb493ed682aedc77901b145856cd1626476611f22c2d8","commit":"5d731c99e89736d7cad5340600a9293cd1b30f08"} -->
- 条件：AC-5
- 测试：test/task-state-stats.test.mjs::CASE-379 文档、受管资源与全量测试契约保持一致且版本维持 0.5.0
- 用例：CASE-379
- 结果：passed
- 来源：executed
- 核实：已核实
- 日志：.tiller/local/20261129-task-state-stats/logs/run-5.log
- 提交：5d731c99e897
- 时间：2026-11-29T06:52:31.651Z

### run-6
<!-- tiller-verify:v1 {"command":"node '\u002d\u002dtest-name-pattern=^CASE-376 start 生成纯人读 task\\.md 与按 11 类任务冻结 stages 的 state\\.json$' \u002d\u002dtest-reporter=./.tiller/local/verify-XVBCe5/reporter.mjs \u002d\u002dtest-reporter-destination=.tiller/local/verify-XVBCe5/report.jsonl test/task-state-stats.test.mjs","exitCode":0,"tree":"789352f639faa3f925917de5de26414decb4bc747dc2936e6d0ef7320f24bf7e","commit":"46bc126848ffbb663d8c68748c712bae8103cb86"} -->
- 条件：AC-1
- 测试：test/task-state-stats.test.mjs::CASE-376 start 生成纯人读 task.md 与按 11 类任务冻结 stages 的 state.json
- 用例：CASE-376
- 结果：passed
- 来源：executed
- 核实：已核实
- 日志：.tiller/local/20261129-task-state-stats/logs/run-6.log
- 提交：46bc126848ff
- 时间：2026-11-29T06:54:10.520Z

### run-7
<!-- tiller-verify:v1 {"command":"node '\u002d\u002dtest-name-pattern=^CASE-377 状态写操作只更新 state\\.json 且 check/resume 实时校验正文与代码防伪$' \u002d\u002dtest-reporter=./.tiller/local/verify-8vwwVv/reporter.mjs \u002d\u002dtest-reporter-destination=.tiller/local/verify-8vwwVv/report.jsonl test/task-state-stats.test.mjs","exitCode":0,"tree":"789352f639faa3f925917de5de26414decb4bc747dc2936e6d0ef7320f24bf7e","commit":"46bc126848ffbb663d8c68748c712bae8103cb86"} -->
- 条件：AC-2
- 测试：test/task-state-stats.test.mjs::CASE-377 状态写操作只更新 state.json 且 check/resume 实时校验正文与代码防伪
- 用例：CASE-377
- 结果：passed
- 来源：executed
- 核实：已核实
- 日志：.tiller/local/20261129-task-state-stats/logs/run-7.log
- 提交：46bc126848ff
- 时间：2026-11-29T06:54:32.617Z

### run-8
<!-- tiller-verify:v1 {"command":"node '\u002d\u002dtest-name-pattern=^CASE-378 11 种任务类型按各自必需环节执行门禁与验收$' \u002d\u002dtest-reporter=./.tiller/local/verify-a11ZaI/reporter.mjs \u002d\u002dtest-reporter-destination=.tiller/local/verify-a11ZaI/report.jsonl test/task-state-stats.test.mjs","exitCode":0,"tree":"789352f639faa3f925917de5de26414decb4bc747dc2936e6d0ef7320f24bf7e","commit":"46bc126848ffbb663d8c68748c712bae8103cb86"} -->
- 条件：AC-3
- 测试：test/task-state-stats.test.mjs::CASE-378 11 种任务类型按各自必需环节执行门禁与验收
- 用例：CASE-378
- 结果：passed
- 来源：executed
- 核实：已核实
- 日志：.tiller/local/20261129-task-state-stats/logs/run-8.log
- 提交：46bc126848ff
- 时间：2026-11-29T06:54:45.226Z

### run-9
<!-- tiller-verify:v1 {"command":"node '\u002d\u002dtest-name-pattern=^CASE-380 resume 与 stats 消费 state\\.json、跳过旧目录并支持多维筛选与报错$' \u002d\u002dtest-reporter=./.tiller/local/verify-7BIwNk/reporter.mjs \u002d\u002dtest-reporter-destination=.tiller/local/verify-7BIwNk/report.jsonl test/task-state-stats.test.mjs","exitCode":0,"tree":"789352f639faa3f925917de5de26414decb4bc747dc2936e6d0ef7320f24bf7e","commit":"46bc126848ffbb663d8c68748c712bae8103cb86"} -->
- 条件：AC-4
- 测试：test/task-state-stats.test.mjs::CASE-380 resume 与 stats 消费 state.json、跳过旧目录并支持多维筛选与报错
- 用例：CASE-380
- 结果：passed
- 来源：executed
- 核实：已核实
- 日志：.tiller/local/20261129-task-state-stats/logs/run-9.log
- 提交：46bc126848ff
- 时间：2026-11-29T06:55:19.753Z

### run-10
<!-- tiller-verify:v1 {"command":"node '\u002d\u002dtest-name-pattern=^CASE-379 文档、受管资源与全量测试契约保持一致且版本维持 0\\.5\\.0$' \u002d\u002dtest-reporter=./.tiller/local/verify-WVfgzX/reporter.mjs \u002d\u002dtest-reporter-destination=.tiller/local/verify-WVfgzX/report.jsonl test/task-state-stats.test.mjs","exitCode":0,"tree":"789352f639faa3f925917de5de26414decb4bc747dc2936e6d0ef7320f24bf7e","commit":"46bc126848ffbb663d8c68748c712bae8103cb86"} -->
- 条件：AC-5
- 测试：test/task-state-stats.test.mjs::CASE-379 文档、受管资源与全量测试契约保持一致且版本维持 0.5.0
- 用例：CASE-379
- 结果：passed
- 来源：executed
- 核实：已核实
- 日志：.tiller/local/20261129-task-state-stats/logs/run-10.log
- 提交：46bc126848ff
- 时间：2026-11-29T06:55:30.733Z

### run-11
<!-- tiller-verify:v1 {"command":"node '\u002d\u002dtest-name-pattern=^CASE-376 start 生成纯人读 task\\.md 与按 11 类任务冻结 stages 的 state\\.json$' \u002d\u002dtest-reporter=./.tiller/local/verify-JLZ3bK/reporter.mjs \u002d\u002dtest-reporter-destination=.tiller/local/verify-JLZ3bK/report.jsonl test/task-state-stats.test.mjs","exitCode":0,"tree":"98e08abb1dab0ec173abaddb561f8f76d485e8ee4b9eb0d4d407e35cc276182d","commit":"92980e47da439dd205324343d605b95210c09fb5"} -->
- 条件：AC-1
- 测试：test/task-state-stats.test.mjs::CASE-376 start 生成纯人读 task.md 与按 11 类任务冻结 stages 的 state.json
- 用例：CASE-376
- 结果：passed
- 来源：executed
- 核实：已核实
- 日志：.tiller/local/20261129-task-state-stats/logs/run-11.log
- 提交：92980e47da43
- 时间：2026-11-29T06:56:13.012Z

### run-12
<!-- tiller-verify:v1 {"command":"node '\u002d\u002dtest-name-pattern=^CASE-377 状态写操作只更新 state\\.json 且 check/resume 实时校验正文与代码防伪$' \u002d\u002dtest-reporter=./.tiller/local/verify-ASXMqY/reporter.mjs \u002d\u002dtest-reporter-destination=.tiller/local/verify-ASXMqY/report.jsonl test/task-state-stats.test.mjs","exitCode":0,"tree":"98e08abb1dab0ec173abaddb561f8f76d485e8ee4b9eb0d4d407e35cc276182d","commit":"92980e47da439dd205324343d605b95210c09fb5"} -->
- 条件：AC-2
- 测试：test/task-state-stats.test.mjs::CASE-377 状态写操作只更新 state.json 且 check/resume 实时校验正文与代码防伪
- 用例：CASE-377
- 结果：passed
- 来源：executed
- 核实：已核实
- 日志：.tiller/local/20261129-task-state-stats/logs/run-12.log
- 提交：92980e47da43
- 时间：2026-11-29T06:56:35.321Z

### run-13
<!-- tiller-verify:v1 {"command":"node '\u002d\u002dtest-name-pattern=^CASE-378 11 种任务类型按各自必需环节执行门禁与验收$' \u002d\u002dtest-reporter=./.tiller/local/verify-uEVM5n/reporter.mjs \u002d\u002dtest-reporter-destination=.tiller/local/verify-uEVM5n/report.jsonl test/task-state-stats.test.mjs","exitCode":0,"tree":"98e08abb1dab0ec173abaddb561f8f76d485e8ee4b9eb0d4d407e35cc276182d","commit":"92980e47da439dd205324343d605b95210c09fb5"} -->
- 条件：AC-3
- 测试：test/task-state-stats.test.mjs::CASE-378 11 种任务类型按各自必需环节执行门禁与验收
- 用例：CASE-378
- 结果：passed
- 来源：executed
- 核实：已核实
- 日志：.tiller/local/20261129-task-state-stats/logs/run-13.log
- 提交：92980e47da43
- 时间：2026-11-29T06:56:47.878Z

### run-14
<!-- tiller-verify:v1 {"command":"node '\u002d\u002dtest-name-pattern=^CASE-380 resume 与 stats 消费 state\\.json、跳过旧目录并支持多维筛选与报错$' \u002d\u002dtest-reporter=./.tiller/local/verify-nsG3Kf/reporter.mjs \u002d\u002dtest-reporter-destination=.tiller/local/verify-nsG3Kf/report.jsonl test/task-state-stats.test.mjs","exitCode":0,"tree":"98e08abb1dab0ec173abaddb561f8f76d485e8ee4b9eb0d4d407e35cc276182d","commit":"92980e47da439dd205324343d605b95210c09fb5"} -->
- 条件：AC-4
- 测试：test/task-state-stats.test.mjs::CASE-380 resume 与 stats 消费 state.json、跳过旧目录并支持多维筛选与报错
- 用例：CASE-380
- 结果：passed
- 来源：executed
- 核实：已核实
- 日志：.tiller/local/20261129-task-state-stats/logs/run-14.log
- 提交：92980e47da43
- 时间：2026-11-29T06:57:22.542Z

### run-15
<!-- tiller-verify:v1 {"command":"node '\u002d\u002dtest-name-pattern=^CASE-379 文档、受管资源与全量测试契约保持一致且版本维持 0\\.5\\.0$' \u002d\u002dtest-reporter=./.tiller/local/verify-xtg7qj/reporter.mjs \u002d\u002dtest-reporter-destination=.tiller/local/verify-xtg7qj/report.jsonl test/task-state-stats.test.mjs","exitCode":0,"tree":"98e08abb1dab0ec173abaddb561f8f76d485e8ee4b9eb0d4d407e35cc276182d","commit":"92980e47da439dd205324343d605b95210c09fb5"} -->
- 条件：AC-5
- 测试：test/task-state-stats.test.mjs::CASE-379 文档、受管资源与全量测试契约保持一致且版本维持 0.5.0
- 用例：CASE-379
- 结果：passed
- 来源：executed
- 核实：已核实
- 日志：.tiller/local/20261129-task-state-stats/logs/run-15.log
- 提交：92980e47da43
- 时间：2026-11-29T06:57:33.525Z

## 自检

交付前运行 check；验收后运行 accept。
