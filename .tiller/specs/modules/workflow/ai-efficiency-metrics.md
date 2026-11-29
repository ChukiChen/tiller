# 任务执行耗时、人工基线与效能统计

## 使用场景

团队和开发者使用任意 AI Coding Agent 配合 `tiller` 推进任务时，希望在不依赖特定宿主 Agent Hook 或私有日志的前提下，自动统计每个任务的 AI/活跃执行耗时、测试验证耗时、人工门禁等待耗时与长闲置时间；同时基于客观多维度特征给出统一口径的人工开发基线工时（并允许人工强制覆盖），通过 `tiller stats` 量化评估 AI 研发提效幅度与流程瓶颈。

## 目标

- 在 `state.json` 中记录精确的 `verifications[].durationMs` 与按「门禁切分 + 活跃时间窗」算法自动计算的 `timing`，兼容所有 Agent。
- 在 `state.json` 中默认按透明可配置的多维度去噪模型（含非编码工程底噪与 4 档技术复杂度）计算 `effort` 人工基线工时，并支持人工通过 `--complexity` 与 `--estimate` 显式调整或强制覆盖。
- 保持 `check` 严格只读、历史 `version: 2` `state.json` 完全向后兼容，并满足记录安全约束。
- 扩展 `tiller stats` 汇总耗时分布、人工基线、预计节省工时与执行加速比，辅助识别执行与审批瓶颈。

## 业务范围

- 做：记录 `verify` 实际执行耗时；维护任务本机活动事件流并汇总任务级活跃执行耗时、测试耗时、人工门禁等待耗时、闲置耗时与按环节拆分；实现多维度去噪模型（含非编码工程底噪与四档复杂度）自动推算人工开发基线工时，支持命令行显式指定复杂度或强制覆盖工时以及工程级系数配置；扩展 `stats` 汇总效能度量并同步文档、全局用例与回归测试。
- 不做：耦合特定 Agent（Codex、Claude Code、Cursor 等）私有日志格式或强制要求宿主配置 Hook；按代码行数单一线性估算工时；破坏历史 `state.json` 解析兼容；修改包版本号或资源契约（保持 `0.5.0`）。
- 假设：零第三方运行时依赖；默认 `idleGapMs` 为 10 分钟（`600000` 毫秒），默认有效研发日工时 `dayHours` 为 `6` 小时；人工门禁确认前的静默尾段统一计入 `humanWaitMs`。

## 关键行为

- **精确测试验证耗时与活跃时间窗统计（`timing`）**：
  - `verify` 实际执行测试时记录从启动到结束的精确耗时 `durationMs`（毫秒，非负整数），包含 `verify.prepare` 与测试进程执行时长；外部 `--reported` 记录不写入执行耗时。
  - 在写盘命令（`start`、`case add`、`confirm`、`verify`、`review`、`accept`、`reopen`）执行时，将命令时间点、脏文件修改时间快照及 `verify` 精确区间追加至任务本机流水，不弄脏 Git 工作区；汇总时补充任务分支相对基线的提交时间戳。
  - 按时间闭环切分：`wallClockMs = activeMs + humanWaitMs + idleMs` 且 `verifyMs <= activeMs`。每次人工确认门禁（`requirements`、`design`、`acceptance`）之前紧邻的静默尾段归入 `humanWaitMs`；`verify` 精确区间无论多长完整计入 `activeMs` 与 `verifyMs`；其余相邻事件间隔不超过 `idleGapMs` 归入 `activeMs`，超过阈值或跨越 `reopen` 断点归入 `idleMs`，单事件孤立点不虚构补时；按环节时间线累加至 `byStage`。
  - `accept` 提交时冻结当前 `timing`；`close` 不改写共享 `state.json`；`reopen` 后继续基于历史与新事件增量重算。
- **多维度人工基线工时与强制覆盖（`effort`）**：
  - 默认基于「非编码工程底噪 +（规格/设计/评审 + 去噪逻辑/测试/文档有效行数 + 跨文件/模块/仓库协同）× 任务类型系数 × 技术复杂度系数」计算人工开发基线工时，按工程档位取整并写入 `humanEstimateMs`、`formulaMs`、`source: "formula"`、`complexity` 与透明依据 `basis`。
  - 有效行数通过 `git diff --numstat -M -w` 排除任务记录、本机目录、锁文件、二进制与自动生成噪声，按 `added + 0.3 * deleted` 计算并分段递减；未显式传入 `--complexity` 时按客观结构信号（跨模块、多仓、性能/安全用例、代码量、规模）自动推断 `low`/`medium`/`high`/`very-high`。
  - `start`、`confirm`、`accept` 支持 `--complexity low|medium|high|very-high` 与 `--estimate <如 30m|1.5h|2h|0.5d|1d>`；一旦人工传入 `--estimate`，记录 `source: "manual"`、评估人 `by` 并保留 `formulaMs` 对照，后续写命令自动更新 `formulaMs` 但不再覆写 `humanEstimateMs` 与 `source`（除非人工再次显式传入 `--estimate`）。
  - 支持在工程元信息中按项目覆盖 `timing.idleGapMs` 及 `effort` 的 `dayHours`、类型乘子、复杂度乘子与底噪参数，`upgrade` 保留该用户配置。
- **只读检查、安全与向后兼容**：
  - `check` 保持严格只读，不修改任务正文、状态文件、工作区或本机活动流水；`timing` 与 `effort` 不参与需求、设计与验收对象摘要哈希，避免确认假失效。
  - 历史不含 `timing`、`effort` 或 `verifications[].durationMs` 的 `version: 2` 任务状态文件继续正常解析。
  - 状态文件仅保存纯数字、固定枚举、简短依据摘要与评估人，不包含本机绝对路径、密钥或敏感信息，继续通过记录安全校验。
- **跨任务效能统计（`tiller stats`）**：
  - 在既有分布与环节健康度之外，新增 `timing`、`effort` 与 `efficiency` 汇总：统计已计任务数、总/平均 `activeMs`、`verifyMs`、`humanWaitMs`、`wallClockMs`、`humanEstimateMs`、预计节省工时 `savedMs`、综合执行加速比 `speedup`、周期对比 `cycleRatio`，并区分 `manual` 与 `formula` 数量；单任务摘要附带关键耗时与基线字段。
  - 缺少 `timing` 或 `effort` 的历史任务静默跳过对应均值与加速比计算，不拉低或污染统计结果。

## 异常与边界

- 非法的 `--estimate` 格式（非正数、未知单位或超过合理上限）或非法 `--complexity` 值返回明确 `INVALID_ARGUMENT` 错误与中文指引。
- 无 Git 环境或初始无提交差异时，公式退化为基于任务类型、规模、AC、设计与复杂度的立项初算，不报错也不写入 `NaN` 或负值。
- 出现系统时钟回拨或乱序时间戳时，所有时间区间做非负单调夹逼，确保不出现负耗时且闭环等式始终成立。
- 当 `activeMs` 为 `0` 时，执行加速比返回 `null` 而非 `Infinity` 或 `NaN`。
- 工程元信息中的 `timing`/`effort` 配置项非法（如非正数或非法类型键）时在读取时明确报错。

## 验收条件

- AC-1: verify 精确记录 durationMs；state.json 自动维护 timing（门禁等待归 humanWaitMs、超阈闲置归 idleMs，满足 wallClockMs = activeMs + humanWaitMs + idleMs 与 verifyMs <= activeMs，并按 byStage 拆分）
- AC-2: state.json 默认按多维度去噪模型与非编码工程底噪自动计算 effort（source=formula，含 complexity 与 basis，支持 project.json 覆盖系数）；start/confirm/accept 支持 --complexity 与 --estimate 人工强制覆盖（source=manual，保留 formulaMs 对照且不被后续公式覆写）
- AC-3: check 保持严格只读（不改写 task.md、state.json、工作区或本机流水）；向后兼容不含 timing、effort 与 durationMs 的历史 version 2 state.json，并满足 recordSafety 无本机绝对路径与敏感信息
- AC-4: tiller stats 正确汇总耗时、人工基线、节省工时与执行加速比，区分 manual 与 formula 数量，历史缺失任务不污染统计均值；同步规格、用例与测试并通过全量检查，版本保持 0.5.0
