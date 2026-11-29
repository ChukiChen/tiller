# 状态文件新增执行耗时、人工基线与效能统计

## 需求

需求来源：`.tiller/specs/modules/workflow/ai-efficiency-metrics.md`

### 使用场景

- 开发者与团队使用任意 AI Coding Agent 配合 `tiller` 推进任务时，希望不依赖特定宿主 Agent Hook 或私有日志即可在 `state.json` 中自动统计任务的 AI/活跃执行耗时、测试验证耗时、人工门禁等待耗时与长闲置耗时。
- 团队希望在每个任务上有一套统一口径、透明可校准的人工开发基线工时（并允许人工强制覆盖），从而通过 `tiller stats` 量化 AI 提效幅度与流程卡点。

### 目标

- 在 `state.json` 中记录精确的 `verifications[].durationMs` 与按「门禁切分 + 活跃时间窗」算法自动维护的 `timing`，兼容所有 Agent。
- 在 `state.json` 中默认按多维度去噪模型与非编码工程底噪自动计算 `effort` 人工基线工时，并支持通过 `--complexity` 与 `--estimate` 人工调整或强制覆盖。
- 保持 `check` 严格只读、向后兼容历史 `version: 2` 任务状态文件，并持续满足记录安全约束。
- 扩展 `tiller stats` 汇总耗时、人工基线、节省工时与执行加速比。

### 业务范围

- 做：记录 `verify` 实际执行耗时；维护本机活动事件流水并汇总活跃执行耗时、测试耗时、人工门禁等待耗时、闲置耗时与环节分布；实现多维度去噪模型（含非编码工程底噪与四档复杂度）自动推算人工开发基线工时，支持命令行显式指定复杂度或强制覆盖工时及工程级系数配置；扩展 `stats` 汇总效能度量并同步规格、全局用例与回归测试。
- 不做：耦合特定 Agent 私有日志或强制宿主 Hook；单一按代码行数线性估算工时；破坏历史 `state.json` 兼容；修改包版本或资源契约（保持 `0.5.0`）。
- 假设：零第三方运行时依赖；默认 `idleGapMs` 为 10 分钟（`600000` 毫秒），默认有效研发日工时 `dayHours` 为 `6` 小时；人工确认门禁前的静默尾段统一计入 `humanWaitMs`。

### 关键行为

- **精确测试耗时与活跃时间窗（`timing`）**：`verify` 实际执行时记录精确 `durationMs`（含 `verify.prepare`）；各写盘命令将事件与脏文件修改时间快照追加到本机活动流水，汇总时结合提交时间与 `verify` 精确区间按闭环切分：`wallClockMs = activeMs + humanWaitMs + idleMs` 且 `verifyMs <= activeMs`，人工门禁确认前静默尾段归 `humanWaitMs`，超阈闲置与 `reopen` 断点归 `idleMs`，并按 `byStage` 拆分。
- **多维度人工基线与人工强制覆盖（`effort`）**：默认按「非编码工程底噪 +（规格/设计/评审 + 去噪有效逻辑/测试/文档行 + 跨文件/模块/仓库协同）× 类型系数 × 四档复杂度系数」计算并取整，写入 `humanEstimateMs`、`formulaMs`、`source: "formula"`、`complexity` 与 `basis`；`start`/`confirm`/`accept` 支持 `--complexity` 与 `--estimate`（如 `30m`/`2h`/`0.5d`/`1d`），人工覆盖后置 `source: "manual"` 并保留 `formulaMs` 对照，后续写命令不再覆写人工结果；系数支持工程元信息覆盖。
- **只读检查、安全与兼容**：`check` 严格只读不落盘；`timing` 与 `effort` 不参与确认对象摘要计算；历史不含上述字段的 `version: 2` 状态文件继续可读；输出不含本机绝对路径或敏感信息。
- **效能统计（`tiller stats`）**：汇总总/平均活跃耗时、测试耗时、人工等待耗时、墙钟耗时、人工基线工时、预计节省工时与综合执行加速比，区分 `manual` 与 `formula` 数量，缺失字段的历史任务静默跳过均值计算。

### 异常与边界

- 非法 `--estimate` 格式、非正数或未知 `--complexity` 返回明确参数错误。
- 无 Git 环境或初始无提交差异时公式安全退化为立项初算，不产生 `NaN` 或负值；`activeMs` 为 `0` 时加速比返回 `null`。
- 时钟回拨或乱序时间戳做非负单调夹逼，保证闭环等式成立且无负耗时。
- 工程元信息中非法 `timing`/`effort` 配置项明确报错拒绝。

### 验收条件

- AC-1: verify 精确记录 durationMs；state.json 自动维护 timing（门禁等待归 humanWaitMs、超阈闲置归 idleMs，满足 wallClockMs = activeMs + humanWaitMs + idleMs 与 verifyMs <= activeMs，并按 byStage 拆分）
- AC-2: state.json 默认按多维度去噪模型与非编码工程底噪自动计算 effort（source=formula，含 complexity 与 basis，支持 project.json 覆盖系数）；start/confirm/accept 支持 --complexity 与 --estimate 人工强制覆盖（source=manual，保留 formulaMs 对照且不被后续公式覆写）
- AC-3: check 保持严格只读（不改写 task.md、state.json、工作区或本机流水）；向后兼容不含 timing、effort 与 durationMs 的历史 version 2 state.json，并满足 recordSafety 无本机绝对路径与敏感信息
- AC-4: tiller stats 正确汇总耗时、人工基线、节省工时与执行加速比，区分 manual 与 formula 数量，历史缺失任务不污染统计均值；同步规格、用例与测试并通过全量检查，版本保持 0.5.0

## 设计

### 方案

详细接口与算法见 `.tiller/specs/modules/workflow/ai-efficiency-metrics-design.md`，核心分层如下：

1. **新增独立指标模块（`src/flow-metrics.ts`）**：集中承载本机活动流水读写（`.tiller/local/<id>/activity.jsonl`）、时间闭环切片纯函数 `computeTaskTiming`、时间字符串解析 `parseEstimateInput`、复杂度推断 `inferTaskComplexity` 与多维度基线计算 `computeTaskEffort`，保持与核心流程编排解耦、易于单元测试。
2. **数据模型与工程配置扩展**：
   - `TaskState` 增加可选 `timing`（`mode`/`idleGapMs`/`wallClockMs`/`activeMs`/`verifyMs`/`humanWaitMs`/`idleMs`/`byStage`/`samples`）与 `effort`（`humanEstimateMs`/`formulaMs`/`source`/`complexity`/`by`/`basis`/`updatedAt`）；`FlowVerification` 增加可选 `durationMs`。
   - `ProjectMetadata` 增加可选 `timing`（`idleGapMs`）与 `effort`（`dayHours`、乘子与底噪覆盖），读取时严格校验并在 `upgrade` 保留用户配置。
3. **采集与写盘时机**：
   - `runAdapterTest` 与 `executeBaseline` 精确记录进程起止毫秒数并写入 `FlowVerification.durationMs` 与活动流水；
   - `start`、`case add`、`confirm`、`verify`、`review`、`accept`、`reopen` 在写盘时记录活动（含一次批量 `stat` 获取脏文件 `mtime`）并刷新 `state.json` 中的 `timing` 与 `effort`；
   - `check` 零写盘，不触发流水写入或状态修改；`timing` 与 `effort` 不纳入需求/设计/验收对象摘要哈希。
4. **`stats` 汇总**：扫描匹配任务后分桶统计含 `timing`/`effort` 的任务，计算总/平均耗时、总预计节省工时 `savedMs`、综合执行加速比 `speedup`（`sum(humanEstimateMs) / sum(activeMs)`，分母为 0 返回 `null`）、周期对比 `cycleRatio` 以及 `manual`/`formula` 分布。

### 失败处理

- 本机活动流水缺失、损坏或单行 JSON 无法解析时忽略坏行并回退到 `state.json` 既有时间戳与 Git 提交记录，不阻断 `confirm`/`verify`/`accept`。
- 无 Git 仓库或 Git diff 调用失败时，工时模型自动降级为仅基于任务元数据、AC 与设计/评审状态计算，不抛未捕获异常。
- 非法 `--estimate`、`--complexity` 或损坏的 `state.json`/`project.json` 指标字段均在校验阶段以稳定错误码明确失败，不写入半截状态。
- 写入 `state.json` 继续沿用统一原子事务 `applyChanges`，异常时可通过 `recover` 恢复。

### 取舍

- **AI 耗时采集**：选择纯 `tiller` 内置的「门禁切分 + 活跃时间窗 + 精确 `verifyMs`」，放弃耦合特定 Agent Hook 或私有会话日志，以换取全 Agent 开箱即用与零维护成本；通过 `mode: "estimated"` 诚实标明估算口径，避免伪造精度。
- **人工基线模型**：选择「非编码工程底噪 + 多维度去噪 Diff + 4 档复杂度」默认计算并允许 `--estimate` 人工强制覆盖，放弃单纯按代码行数线性折算（会严重低估技术预研、死锁排查与在线迁移，并高估样板 CRUD）；人工覆盖时保留 `formulaMs` 便于后续团队按历史偏差校准参数。
- **性能取舍**：单次写命令仅执行一次 `git diff --numstat -M -w` 与一次 `git log`，避免逐文件子进程调用；`check` 不做耗时重算写盘，保证高频只读自检零开销。

### 影响与风险

- **兼容性**：新增字段全部可选，历史 `version: 2` `state.json` 与既有 `project.json` 无需迁移即可直接读写；资源与包版本保持 `0.5.0`。
- **风险与缓解**：
  - 语义复杂度（如仅改 15 行的线上死锁）仅靠 Diff 结构难以自动识别为 `very-high`：通过 `--complexity` 与 `--estimate` 允许人工显式修正，并在 `basis` 透明展示当前采用的复杂度与依据。
  - Windows 文件 `mtime` 精度与换行差异：有效行数使用 `git diff -w` 忽略空白/换行噪声，时间戳做非负单调夹逼，避免出现负值或破坏闭环等式。
  - `state.json` 体积与安全：仅存聚合标量与短摘要，不存原始事件列表或本机路径，复用 `recordSafety` 校验。

### 验证入口

- `npm run lint`、`npm run typecheck`、`npm run build`
- `npm test`（新增覆盖 `timing` 闭环切段、`effort` 多维模型与强制覆盖、`check` 只读与历史兼容、`stats` 效能汇总的单元与端到端用例）
- `npm run test:package`
