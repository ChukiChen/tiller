# 任务状态文件、类型环节矩阵与统计命令

<!-- tiller-task:v1 {"version":1,"id":"20261129-task-state-stats","type":"feature","size":"standard","created":"2026-11-29T04:13:09.279Z","base":"72236b635d8c77c65db7bc705b7c1c2367f24940","scope":["src","test","resources",".tiller/specs",".tiller/cases",".tiller/rules",".tiller/context",".tiller/usage.md",".tiller/index.md","AGENTS.md",".tiller/task"],"format":"structured","slug":"task-state-stats","summary":"纯分离 state.json、11类声明式环节矩阵与 stats 统计"} -->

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

<!-- 写关键做法、接口与数据流；引用已有规格，不复制全文。 -->

### 失败处理

<!-- 写失败、回滚与恢复方式。 -->

### 取舍

<!-- 写备选方案与选择理由；没有备选时说明原因。 -->

### 影响与风险

<!-- 写受影响范围、兼容性和风险缓解。 -->

### 验证入口

<!-- 写可重跑的短测试入口；不塞长命令菜谱。 -->

## 确认

| 部分 | 确认人 | 时间 | 短提交 | 原话 |
| --- | --- | --- | --- | --- |
| 需求 | ChukiChen | 2026-11-29T04:18:16.938Z | 72236b635d8c | 确认需求 |

<!-- tiller-confirm:v1 {"gate":"requirements","object":"需求正文（目标、范围与验收条件）","subject":"70bbc35365bbe5ad40ccf78a48eae629581446c2a983e1c57b11d22d790c6563","commit":"72236b635d8c77c65db7bc705b7c1c2367f24940","by":"ChukiChen","quote":"确认需求","at":"2026-11-29T04:18:16.938Z"} -->

## 验证

尚无验证。

## 自检

交付前运行 check；验收后运行 accept。
