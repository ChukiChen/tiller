# 任务状态文件、类型环节矩阵与统计命令

## 使用场景

开发者与 AI 使用 `tiller` 推进不同类型任务时，希望任务记录既方便人直接阅读与审阅，又能以稳定结构化 JSON 支持任务续接和跨任务统计；同时，非代码类任务（如需求、分析、调研、评审、文档）应按各自真实必需环节流转，而不再被硬绑定到单元测试门禁，且整体保持轻量、不恢复重型阶段引擎。

## 目标

- 将任务记录纯分离为「人读文档 `task.md`」与「唯一结构化事实源 `state.json`」，彻底移除 `task.md` 中的 HTML 注释元数据及底部确认/验证/评审渲染，且不背历史注释格式兼容包袱。
- 在 `tiller start` 创建任务时，按 11 种任务类型与 `small`/`standard` 规模的纯声明式配置表，冻结该任务的 `stages` 环节清单并持续维护环节级验收结果与返工次数。
- 保持轻量门禁与防伪校验不变：实时核对正文与代码树摘要，绝不盲信静态状态；不新增阶段切换命令或额外默认人工确认节点。
- 提供 `tiller stats` 统计命令并更新 `tiller resume`，基于 `state.json` 输出任务总览与环节健康度。

## 业务范围

- 做：任务记录纯分离为易读 `state.json` 与纯人读 `task.md`；11 种任务类型 × 两种规模的声明式环节矩阵与 7 个标准环节原语（`requirements`、`design`、`cases`、`baseline-fail`、`verify`、`review`、`acceptance`）；各流程命令与自检切换至 `state.json` 驱动；新增 `tiller stats` 统计命令；同步规格、规则、使用指引、全局用例与回归测试。
- 不做：AI 执行耗时采集与耗时统计；恢复多文件审计目录、全文确认快照、证据包或重型阶段流转/扩展引擎；兼容解析仅含旧 HTML 注释的遗留任务记录；修改包版本号或资源契约（保持 `0.5.0`）。
- 假设：零第三方运行时依赖；新任务目录统一写入 `task.md` 与 `state.json`；历史无 `state.json` 的旧任务目录在列表扫描中静默跳过，显式按旧任务编号操作时返回明确错误。

## 关键行为

- **纯分离与易读 `state.json`**：`tiller start` 写入纯人读 `task.md`（仅含标题、需求与设计正文，无 HTML 注释与确认/验证/评审/自检段）和 2 空格缩进、按人读顺序排布的 `state.json`（顶层基本信息与当前阶段 → `stages` 环节验收矩阵 → `verifications` / `review` / `closures` 明细）。
- **声明式 11 类任务环节矩阵**：`start` 根据 `type` 与 `size` 从静态配置表实例化并冻结 `stages`：
  - `feature` / `improvement`（`standard`）：必需 `requirements`、`design`、`cases`、`verify`、`acceptance`，可选 `review`；`small` 省去 `design`。
  - `bugfix`（`standard` / `small`）：同上并新增必需 `baseline-fail`（基线失败先行）环节。
  - `migration`（`standard`）：必需 `requirements`、`design`、`cases`、`verify`、`review`、`acceptance`；`small` 为必需 `requirements`、`cases`、`verify`、`acceptance`，可选 `review`。
  - `operations`（`standard`）：必需 `requirements`、`design`、`verify`、`acceptance`，可选 `cases`、`review`；`small` 为必需 `requirements`、`verify`、`acceptance`，可选 `review`。
  - `validation`（全部规模）：必需 `requirements`、`cases`、`verify`、`acceptance`，可选 `review`。
  - `review`（全部规模）：必需 `requirements`、`review`、`acceptance`。
  - `requirements` / `documentation`（全部规模）：必需 `requirements`、`acceptance`，可选 `review`。
  - `analysis`（全部规模）：必需 `requirements`、`acceptance`，可选 `design`、`review`。
  - `research`（全部规模）：必需 `requirements`、`acceptance`，可选 `verify`、`review`。
- **环节级验收状态与实时防伪**：`confirm`、`verify`、`review`、`accept`、`reopen` 只写 `state.json`（不改写 `task.md`），记录各环节状态（`pending`、`in_progress`、`passed`、`failed`、`invalidated`、`skipped`）、`attempts`、`completedAt`、`summary` 与防伪 `evidence`（`subject`/`tree`/`commit`/`by`）；`check` 与 `resume` 始终结合 `task.md` 正文与代码树摘要实时核验，内容漂移时标出失效，且 `check` 保持只读不弄脏工作区。
- **续接与统计**：`tiller resume` 直接基于 `state.json` 展示当前阶段、环节状态与下一步；`tiller stats` 扫描共享任务记录与活跃任务工作树中的 `state.json`，支持 `--type`、`--size`、`--stage`、`--since`、`--until`、`--json`，输出任务总览（总数及按类型、规模、阶段分布）与环节健康度（各环节通过率、平均/累计返工次数及失败/失效分布）。

## 异常与边界

- 显式读取无 `state.json` 的历史任务或损坏的 `state.json` 时返回明确错误码与中文指引，不静默回退到已退役的 HTML 注释解析。
- 列表扫描（`resume`、`stats`、`doctor`、`plan status`）遇到无 `state.json` 的历史任务目录时安静跳过，不阻断正常工程。
- `tiller stats` 遇到无效筛选参数（未知 `type`、`size`、`stage` 或非法日期）时返回参数错误。
- `state.json` 不得包含密钥、token、凭据或本机绝对路径，复用既有记录安全校验。
- 已验收任务合入后的 `close` 仍只清理本机目录与分支，不改写共享 `state.json` 或 `task.md`。

## 验收条件

- AC-1: tiller start 生成纯人读 task.md（仅含需求与设计正文，无 HTML 注释元数据及确认/验证/评审段）与格式化易读 state.json，并按 11 种任务类型与 small/standard 规模的声明式配置表冻结 stages 环节清单
- AC-2: confirm、verify、review、accept 与 reopen 仅更新 state.json（不改写 task.md），维护环节级状态与返工次数；check 与 resume 实时校验正文与代码树摘要，正文或代码变动时检出环节失效而不盲信静态状态
- AC-3: 全部 11 种任务类型按各自必需环节执行门禁与验收，6 类非代码任务不再强制要求单元测试，bugfix 显式追踪 baseline-fail 环节，migration（standard）要求 review 通过，不引入重型阶段引擎
- AC-4: tiller resume 与新增 tiller stats 基于 state.json 运行，扫描时跳过无 state.json 的历史任务目录，显式指定旧任务编号返回明确错误，stats 支持 --type/--size/--stage/--since/--until/--json 输出任务总览与环节健康度
- AC-5: 同步更新规格、规则、使用指引、全局用例与测试，全量 lint、typecheck、build、npm test 与 test:package 通过，版本保持 0.5.0
