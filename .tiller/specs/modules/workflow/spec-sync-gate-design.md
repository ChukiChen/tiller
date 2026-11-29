# 代码任务全局规格与模块设计同步强门禁设计

关联需求：[spec-sync-gate.md](spec-sync-gate.md)

## 方案

1. **状态模型扩展（`src/flow-types.ts`、`src/flow-doc.ts`）**
   - 在 `FlowMeta` 与 `TaskState` 增加可选字段 `specSync?: TaskSpecSync`：
     - `TaskSpecSync`: `{ requirements?: TaskSpecSyncExemption; design?: TaskSpecSyncExemption }`
     - `TaskSpecSyncExemption`: `{ exempt: true; reason: string }`
   - `parseTaskState` 严格校验 `specSync` 结构（`exempt === true`、非空且不超过 400 字符的 `reason`）；缺失 `specSync` 的历史 `version: 2` 状态文件保持原样可读。
   - **确认对象摘要兼容**：`requirementsSubject` 仅在 `task.meta.specSync?.requirements` 存在时纳入该对象，`designSubject` 仅在 `task.meta.specSync?.design` 存在时纳入该对象；因此未声明豁免的历史已验收任务摘要完全不变，而新增/修改/移除豁免声明或理由会立即使对应确认失效。

2. **CLI 参数扩展（`src/cli.ts`、`src/flow.ts`）**
   - `start` 与 `confirm <id> requirements` 支持 `--no-spec-change` 与 `--spec-reason "<理由>"`；
   - `start` 与 `confirm <id> design` 支持 `--no-design-sync` 与 `--design-reason "<理由>"`；
   - 校验规则：
     - 开关与理由必须成对提供（单传开关或单传理由以 `INVALID_FLOW_INPUT` 拒绝）；
     - 理由经 `safeInput(text(reason, ..., 400), ...)` 校验，拒绝空白、超长、密钥或本机绝对路径；
     - `start` 同时传 `--requirement-file` 与 `--no-spec-change`，或 `confirm requirements` 在任务已引用 `.tiller/specs/...` 时同时传 `--no-spec-change`，以 `INVALID_FLOW_INPUT` 拒绝；
     - 若任务先在 `start` 声明了豁免，随后补写了 specs 引用或模块 `design.md` 更新并在 `confirm` 未再传豁免开关，则自动清除对应的过时豁免。
   - `start` 不因新模块 specs 尚未创建而阻断；对 4 类代码任务未挂 specs 且未豁免时，在返回 `warnings` 中给出明确提醒。

3. **三段强门禁与判定边界（`src/flow-doc.ts`、`src/flow.ts`、`src/flow-check.ts`）**
   - 定义 `SPEC_SYNC_CODE_TYPES = new Set(['feature', 'improvement', 'bugfix', 'migration'])`。
   - **门禁 A：需求规格同步（`SPEC_SYNC_REQUIRED`）**
     - 适用：4 类代码任务（`small` 与 `standard`），非 `historicalAccepted`。
     - 卡点：`confirmFlow`（`requirements`/`design`/`acceptance`）与 `evaluateFlow`（`check`/`accept`）。
     - 规则：须满足 `referencedSpecPaths(task).length > 0` 或 `task.meta.specSync?.requirements` 已登记；两者皆无或同时并存均阻断并输出可执行指引。
   - **门禁 B：模块专题规格挂链（`SPEC_TOPIC_UNLINKED`）**
     - 适用：任意引用了 `.tiller/specs/modules/<模块>/<专题>.md`（文件名非 `requirements.md` 与 `design.md`）的未验收任务。
     - 卡点：`confirmFlow`（`requirements`/`design`/`acceptance`）与 `evaluateFlow`（`check`/`accept`）。
     - 规则：校验 `.tiller/specs/modules/<模块>/requirements.md` 存在，且正文包含对该 `<专题>.md`（或完整工程路径）的明确引用；缺失则阻断并指出主文件路径与专题文件名。
   - **门禁 C：`standard` 模块主 `design.md` 同步（`DESIGN_SYNC_REQUIRED`）**
     - 适用：4 类代码任务的 `standard` 规模，非 `historicalAccepted`。
     - 卡点：`confirmFlow`（`design`/`acceptance`）与 `evaluateFlow`（`check`/`accept`）。
     - 目标路径推导：从 `referencedSpecPaths(task)` 提取 `.tiller/specs/modules/<模块>/` 模块集合；有模块时要求各对应 `.tiller/specs/modules/<模块>/design.md` 均存在、含有效非占位内容且在 `changedFiles`（相对 `task.meta.base`）中已更新；无模块引用（如仅引用顶层 specs 或已声明需求豁免）时，要求 `.tiller/specs/design.md` 或任意 `.tiller/specs/modules/*/design.md` 存在有效非占位内容且相对基线已更新；否则须有 `task.meta.specSync?.design` 豁免。
     - `changedFiles` 复用单次 `FlowGitSnapshot`，不引入逐文件 Git 调用。

4. **`check` 只读与回写提示修正（`src/flow-check.ts`）**
   - `check` 零写盘，仅读取 `state.json`、`task.md`、specs 文件与既有 `FlowGitSnapshot`。
   - 修正 `writebackWarning` 触发条件：不再因 `requirementBackedBySpecs(task)` 直接跳过；仅当任务基线后已有 `.tiller/specs/` 或 `.tiller/context/` 改动，或任务已具备对应显式豁免时省略通用未回写提示，否则给出精准路径与提纲提示。

5. **受管规则与前置告知同步（`resources/`、`.tiller/`、`AGENTS.md`）**
   - 在 `resources/rules/activities/requirements.md`、`resources/rules/activities/design.md` 写清开工检索 `.tiller/specs/` 与 `.tiller/cases/`、在需求/设计确认前主动向用户列出拟新建/更新清单或豁免理由，以及模块主文件与专题文件挂链约定；
   - 精炼更新 `resources/entry.md`、`resources/usage.md`、`resources/rules/core.md`、`src/cli.ts` HELP，确保必读 4 文件总字符数严格 `<= 8000` 且 `core.md < 4000`；同步本仓 `.tiller/`、`AGENTS.md`、`.tiller/project.json` 与 `.tiller/context/project.md`。

## 失败处理

- 参数缺失、理由空白、开关冲突或不安全内容在写盘前直接抛出 `INVALID_FLOW_INPUT` / `UNSAFE_RECORD`，不修改 `task.md` 或 `state.json`。
- 门禁失败（`SPEC_SYNC_REQUIRED`、`SPEC_TOPIC_UNLINKED`、`DESIGN_SYNC_REQUIRED`）在写入确认与自动提交前中断，保留原任务记录与工作区干净状态；用户补齐 specs/主文件链接/模块 `design.md` 或补充显式豁免后可直接重试 `confirm`。
- 无 Git 环境导致 `changedFiles` 返回 `null` 时，模块 `design.md` 门禁降级为校验文件存在且非空壳（或已显式豁免），并在 `warnings` 说明已跳过基线 diff 比对，不抛未捕获异常。
- 历史已验收任务（`historicalAccepted`）跳过三项新门禁，按原 acceptance 证据复核。

## 取舍

- **卡在 `confirm`/`check`/`accept` 而非 `start`**：因 tiller 禁止在默认分支直改 specs，新模块必须在 `start` 建好 worktree 后才能创建 `.tiller/specs/modules/<模块>/`，故 `start` 只告警不阻断，由 `confirm` 及后续门禁严格把关。
- **使用「绑定 specs 或显式豁免理由」而非强制每次修改 specs**：兼顾事实完整与纯内部 bugfix/重构体验；豁免理由绑定确认摘要并展示给确认人，杜绝静默跳过。
- **不维护源码目录到 specs 模块的猜测映射**：源码文件与业务模块并非 1:1 对应，语义归属由大模型读全局 specs 判断并向确认人披露，CLI 守住确定性的存在性、挂链、AC 一致性、设计同步与豁免校验边界。

## 影响与风险

- **现有测试与脚手架影响**：部分既有测试夹具（及 `scripts/package-smoke.mjs`）使用 `start --requirement` 测试与规格无关的流程环节，需按新门禁补齐夹具 specs 关联或显式测试豁免理由，不得删除、跳过或弱化原有断言；`test/specs-overflow-gate.test.mjs` 的专题夹具同步在模块主 `requirements.md` 补挂链接。
- **必读文档字数预算风险**：当前必读 4 文件已达 7981/8000 字符，修改 `entry.md`/`usage.md`/`core.md` 时需同步压缩冗余措辞，将完整操作说明放在按需读取的 `activities/requirements.md` 与 `activities/design.md`，并由 `test/rules.test.mjs` 回归锁定。
- **兼容性**：`state.json` 仍为 `version: 2`，`specSync` 全可选，未设豁免时既有确认哈希不变；资源与包版本保持 `0.5.0`。

## 验证入口

- `npm run lint`、`npm run typecheck`、`npm run build`
- `npm test`（新增 `test/spec-sync-gate.test.mjs` 锁定 `AC-1`～`AC-5` 与全部回归套件）
- `npm run test:package`
