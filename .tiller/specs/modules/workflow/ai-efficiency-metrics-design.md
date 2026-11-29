# 任务执行耗时、人工基线与效能统计设计

## 1. 模块拆分与边界

新增独立纯计算与采集模块 `src/flow-metrics.ts`，避免把耗时切片和工时模型塞进 `flow.ts` 或 `flow-doc.ts`：

- `src/flow-types.ts`：扩展 `TaskComplexity`（`'low' | 'medium' | 'high' | 'very-high'`）、`TaskTiming`、`TaskEffort`、`FlowVerification.durationMs`、`TaskState.timing`、`TaskState.effort`，以及 `FlowStartInput`/`FlowConfirmInput` 的可选 `complexity` 与 `estimate`。
- `src/types.ts` & `src/core.ts` & `src/upgrade.ts`：在 `ProjectMetadata` 增加可选 `timing?: ProjectTimingConfig` 与 `effort?: ProjectEffortConfig`，读取时校验并在 `upgrade` 应用时保留用户配置。
- `src/flow-metrics.ts`：
  - 本机活动流水读写（`.tiller/local/<id>/activity.jsonl`）：记录写命令时间点、脏文件 `mtimeMs` 快照与 `verify` 精确起止区间；损坏行安全跳过。
  - 纯函数 `computeTaskTiming(...)`：融合活动流水、Git 提交时间戳、`verify` 精确区间、确认门禁与 `reopen` 断点，按闭环公式输出 `TaskTiming`。
  - 纯函数 `parseEstimateInput(...)` / `inferTaskComplexity(...)` / `computeTaskEffort(...)`：解析 `30m`/`1.5h`/`0.5d`/`1d`，读取去噪 `git diff --numstat -M -w`，结合非编码工程底噪 $H_{\text{eng}}$、分段有效行数、协同扩散度与类型/复杂度系数计算 `formulaMs`，尊重已锁定的 `manual` 覆盖。
- `src/flow-verify.ts`：在 `runAdapterTest` 与 `executeBaseline` 精确计时，填充 `FlowVerification.durationMs` 并将区间写入本机活动流水后刷新 `state.json`。
- `src/flow.ts` & `src/cases.ts` & `src/cli.ts`：在 `start`/`case add`/`confirm`/`review`/`accept`/`reopen` 写盘前记录本机活动并同步 `timing` 与 `effort`；CLI 支持 `--complexity` 与 `--estimate`；`check` 零写盘。
- `src/stats.ts`：扩展 `TaskStatsReport` 与 `StatsTaskSummary`，新增 `timing`、`effort`、`efficiency` 汇总。

## 2. 耗时闭环切段算法（`computeTaskTiming`）

1. **边界确定**：`startMs = Date.parse(task.createdAt)`，`endMs = max(startMs, latestEffectiveAcceptanceAt ?? task.updatedAt)`，`wallClockMs = endMs - startMs`。
2. **事件收集**：
   - 离散工作点：本机活动流水的命令与脏文件 `mtime` 快照、任务分支 `base..HEAD` 非自动确认提交时间、`review`/`case add`/`start` 时间戳；
   - 精确区间：`verifications` 中 `source === 'executed'` 且含 `durationMs` 的 `[at - durationMs, at]`（与活动流水中的 `verify` 区间去重并集）；
   - 门禁点：`confirmations` 中 `requirements`、`design`、`acceptance` 的 `at`；
   - 断点：`closures` 中 `action === 'reopen'` 的 `at`。
3. **区间分类（严格互斥覆盖 `[startMs, endMs]`）**：
   - 先对 `verify` 精确区间求并集，得到 `verifyIntervals`（其总长度即 `verifyMs`）。
   - 对每个门禁时间 `t_gate`，查找位于上一门禁/断点之后且 `< t_gate` 的最后一次工作事件或 `verify` 区间终点 `t_prev`；若 `t_prev < t_gate` 且两者间无其他工作活动，则 `[t_prev, t_gate]` 归入 `humanWaitIntervals`（并从 `verifyIntervals` 差集确保互斥）。
   - 对剩余未归类段按工作事件与 `verify` 区间边界切分：相邻工作点间隔 `<= idleGapMs` 且不跨越门禁等待或 `reopen` 断点时归入 `activeIntervals`；否则归入 `idle`。
   - 合并 `activeIntervals ∪ verifyIntervals` 得到最终活跃区间集，`activeMs = sum(mergedActive)`，`humanWaitMs = sum(humanWaitIntervals)`，`idleMs = wallClockMs - activeMs - humanWaitMs`（兜底夹逼 `>= 0`）。
4. **按环节归属 `byStage`**：依据确认与验证时间线为每段活跃区间按区间终点归属到对应 `StageId`，保证 `sum(byStage) === activeMs`（当 `activeMs > 0`）。

## 3. 多维度工时基线模型（`computeTaskEffort`）

$$\text{rawHours} = H_{\text{eng}}(\text{type}, \text{size}, \text{cplx}) + \big(H_{\text{spec}} + H_{\text{code}} + H_{\text{test}} + H_{\text{doc}} + H_{\text{coord}}\big) \times M_{\text{type}} \times M_{\text{cplx}}$$

- 去噪 Diff：`git diff --numstat -M -w <base>..HEAD` + 工作区未提交改动去重（在 `accept` 提交后按验收提交或 `HEAD` 统计），排除 `.tiller/task/<id>/`、`.tiller/local/`、`.git/`、常见 lockfile、二进制（`-`）与构建目录；有效行 $L = \text{added} + 0.3 \times \text{deleted}$。
- 按文件类型拆分逻辑代码、测试文件（`test/` 或 `*.test.*`/`*.spec.*`）与文档/规格（`*.md`、`.tiller/specs/`、`.tiller/cases/`、`.tiller/context/`）。
- 取整规则：`< 1h` 按 `0.25h` 取整（下限 `0.25h`），`1h ~ 8h` 按 `0.5h` 取整，`> 8h` 按 `1h` 取整。
- 覆盖规则：
  - 未传 `--estimate` 且现有状态非 `manual` → `source: 'formula'`, `humanEstimateMs = formulaMs`。
  - 传入 `--estimate` → `source: 'manual'`, `humanEstimateMs = parsedMs`, `by = confirmer`, 同时保留最新 `formulaMs`。
  - 现有状态已是 `manual` 且本次未传 `--estimate` → 保持原 `humanEstimateMs`/`source`/`by` 不变，仅同步最新 `formulaMs` 与 `basis`。

## 4. 性能与安全约束

- 每次写命令最多执行一次 `git diff --numstat -M -w` 与一次 `git log --format=%aI`，绝不把 Git 调用放进逐文件循环；脏文件 `mtime` 复用 `readGitStatus` 已有列表并发 `stat`。
- `activity.jsonl` 位于 `.tiller/local/<id>/`，不进入 Git，随 `close`/`abandon` 整体清理；`state.json` 不写入任何本机路径。
- `parseTaskState` 对新增可选字段做严格类型与非负数值校验，缺失时安静兼容历史 `version: 2` 文件。
