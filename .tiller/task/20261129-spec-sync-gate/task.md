# 代码任务全局规格与模块设计同步强门禁

## 需求

需求来源：`.tiller/specs/modules/workflow/spec-sync-gate.md`

### 使用场景

- 开发者或 AI 在推进代码任务（新增模块或修改已有模块）时，若仅用短目标 `start --requirement` 绕过 `--requirement-file`，或只更新了专项需求文档而未同步模块主 `requirements.md` / `design.md`，会导致全局 `.tiller/specs/` 碎片化且与实际代码事实脱节。
- 用户希望在需求确认与设计确认之前就能明确看到“当前全局 specs 是否已覆盖本模块/本需求，以及本次拟新建或补充更新哪些全局 specs、design 与 cases”，并由 CLI 强门禁防止静默漏更新或专题文件失联。

### 目标

1. 为 4 类代码任务（`feature`、`improvement`、`bugfix`、`migration`，含 `small` 与 `standard`）建立需求规格同步强门禁：要么关联稳定 `.tiller/specs/...` 并满足 `SPEC_OVERFLOW` 一致性，要么显式声明不改需求 specs 及理由。
2. 为模块专题 specs 建立主文件挂链强门禁：当任务引用 `.tiller/specs/modules/<模块>/<专题>.md`（非 `requirements.md`/`design.md`）时，模块主 `requirements.md` 必须存在且包含指向该专题文件的链接/引用，防止专题文件漂离模块主入口。
3. 为 `standard` 代码任务建立模块主 `design.md` 同步强门禁：要么同步更新对应模块主 `design.md`（无模块引用时为 `.tiller/specs/design.md`）且内容非空壳（含另建 `<专题>-design.md` 时在主 `design.md` 补挂摘要与链接），要么显式声明不改模块设计及理由。
4. 在受管规则中明确要求 AI 在展示需求/设计待用户确认前，先核对全局 `.tiller/specs/` 与 `.tiller/cases/` 并主动提示拟新建或更新的全局文件清单（或不更新理由）。
5. 保持 `start` 可在新建模块 specs 前先创建任务 worktree，保持 `check` 严格只读与历史已验收任务向后兼容，版本号保持 `0.5.0`。

### 业务范围

- 做：在 `confirm`、`check`、`accept` 增加代码任务需求 specs 同步门禁、模块专题主文件挂链门禁与 `standard` 模块主 `design.md` 同步门禁；支持显式豁免参数与理由并绑定确认对象摘要；在 `start` 未挂 specs 且未豁免时给出明确提示；同步受管规则、使用指引、CLI 帮助、全局规格、全局用例与测试。
- 不做：在 `start` 阶段阻断尚无模块 specs 的新建任务；在默认分支自动改写或创建全局 specs；对非代码任务（`documentation`/`analysis`/`research`/`review`/`requirements`/`operations`）与 `validation` 施加此强门禁；追溯改写或判废已验收历史任务；修改包版本或资源契约（保持 `0.5.0`）。
- 假设与待确认：模块归属与需求语义是否被现有 specs 覆盖仍由执行者/AI 结合 `.tiller/specs/` 判断并在确认节点呈报确认人复核；CLI 负责确定性的路径存在性、专题挂链、AC 挂载、模块主 `design.md` 实质内容/变更与豁免理由校验。

### 关键行为

1. **需求 specs 同步强门禁**：对 `feature`/`improvement`/`bugfix`/`migration` 任务，在 `confirm requirements`、`check`、`accept` 校验任务是否已引用稳定 `.tiller/specs/...`（含 `--requirement-file` 或正文「需求来源」标注）或已登记显式需求 specs 豁免及非空理由；两者均缺失时以稳定错误码阻断，给出补充 specs 或显式豁免的可执行指引。
2. **模块专题 specs 挂链强门禁**：当任务引用了 `.tiller/specs/modules/<模块>/<专题>.md`（且文件名不是 `requirements.md` 或 `design.md`）时，在 `confirm requirements`、`check`、`accept` 校验同模块 `.tiller/specs/modules/<模块>/requirements.md` 存在且正文包含该专题文件引用（相对文件名 `<专题>.md` 或完整工程路径），缺失时阻断并指引先在主 `requirements.md` 补挂索引与摘要。
3. **`standard` 模块主 `design.md` 同步强门禁**：对 4 类代码任务的 `standard` 规模，在 `confirm design`、`check`、`accept` 校验对应模块 `.tiller/specs/modules/<模块>/design.md`（若仅引用顶层 specs 或已声明需求豁免，则校验本次是否存在非空壳的模块 `design.md` 或顶层 `.tiller/specs/design.md` 更新）存在、非空壳且相对任务基线有变更，或已登记显式设计同步豁免及非空理由；否则阻断并指出具体路径与指引。
4. **豁免声明与确认绑定**：豁免状态与理由记录在 `state.json` 并受 `recordSafety` 约束；修改豁免声明或理由会使对应的需求确认或设计确认失效，要求确认人重新确认。
5. **`start` 友好提示与 `check` 精准回写提示**：`start` 不因新模块 specs 尚未创建而阻断，但对未挂 specs 且未声明豁免的代码任务返回明确提醒；`check` 保持严格只读，不再因任务使用了 `--requirement-file` 就静默跳过回写检查。
6. **受管规则前置告知与模块文件约定**：受管入口、使用指引与规则要求 AI 在展示需求/设计待确认前，先比对 `.tiller/specs/` 与 `.tiller/cases/` 并主动向用户列出拟新建/更新的全局 specs、design、cases 清单或豁免理由，明确模块主文件作唯一入口、专题文件须回链主文件，同时满足必读字符预算。

### 异常与边界

- 仅提供豁免开关但理由为空、纯空白、超长或含不安全信息（密钥/本机绝对路径）：以参数或记录安全错误拒绝。
- 既引用了 `.tiller/specs/...` 又同时声明不改需求 specs 豁免，或引用 specs 不存在/AC 溢出：按既有 `SPEC_OVERFLOW` 或明确参数冲突规则处理，不静默放行。
- 任务引用专题 spec 但同模块 `requirements.md` 缺失或未包含该专题链接：阻断并给出需要补链的主文件路径与专题名。
- 无 Git 环境无法读取基线 diff 时：模块 `design.md` 门禁降级为校验文件存在且非空壳（或已显式豁免），并保留提示，不误报崩溃。
- 已验收历史任务（`historicalAccepted`）：继续按 acceptance 证据复核，不因本门禁追溯失败；不含新豁免字段的历史 `version: 2` `state.json` 正常可读。

### 验收条件

- AC-1: 代码任务（feature/improvement/bugfix/migration，含 small 与 standard）在 confirm requirements、check 与 accept 时须关联稳定 .tiller/specs/ 或显式声明不改需求规格及理由，缺失时阻断并给出补充或豁免指引；非代码与 validation 任务不受此阻断，start 不因新模块 specs 尚未创建而阻断
- AC-2: 任务引用模块专题 specs（.tiller/specs/modules/<模块>/<专题>.md，非 requirements.md/design.md）时，在 confirm requirements、check 与 accept 须校验同模块主 requirements.md 存在且已引用该专题文件，缺失时阻断并指引先在主文件补挂索引与摘要
- AC-3: standard 代码任务在 confirm design、check 与 accept 时须保证对应模块主 design.md（无模块引用时为顶层 .tiller/specs/design.md）存在、非空壳且相对任务基线已同步更新，或显式声明不改模块设计及理由，缺失时阻断并给出具体路径与指引；豁免声明变更会使对应确认失效
- AC-4: 豁免声明与理由记入 state.json、保持 check 只读并满足 recordSafety 与历史 version 2 状态兼容；已验收历史任务按 acceptance 证据复核不追溯阻断；check 对未回写 specs/design 给出精准提示
- AC-5: 受管规则（entry/usage/core/requirements/design）、CLI 帮助、全局规格、用例与测试同步，明确要求确认前主动提示拟新增或更新的全局 specs/design/cases 清单及专题挂链约定；必读字符预算与全量测试通过，版本保持 0.5.0

## 设计

### 方案

详细接口与边界见 `.tiller/specs/modules/workflow/spec-sync-gate-design.md`（并已汇总回 `.tiller/specs/modules/workflow/design.md` 第 17 节）：

1. **状态模型扩展（`src/flow-types.ts`、`src/flow-doc.ts`）**：`FlowMeta` 与 `TaskState` 增加可选 `specSync?: { requirements?: { exempt: true; reason: string }; design?: { exempt: true; reason: string } }`；`requirementsSubject` 与 `designSubject` 仅在对应豁免存在时纳入哈希，保证历史未豁免任务确认摘要不变，而豁免增删改立即使对应确认失效。
2. **CLI 参数（`src/cli.ts`、`src/flow.ts`）**：`start` 与 `confirm requirements` 支持 `--no-spec-change --spec-reason "<理由>"`；`start` 与 `confirm design` 支持 `--no-design-sync --design-reason "<理由>"`。成对必填且受 `safeInput`/`recordSafety` 约束；`start` 未挂 specs 且未豁免时不阻断，仅输出提示。
3. **三项强门禁（`src/flow-doc.ts`、`src/flow.ts`、`src/flow-check.ts`）**：
   - `SPEC_SYNC_REQUIRED`：4 类代码任务（`feature`/`improvement`/`bugfix`/`migration`）在 `confirm requirements`/`check`/`accept` 须引用 `.tiller/specs/...` 或具备需求豁免；
   - `SPEC_TOPIC_UNLINKED`：引用 `.tiller/specs/modules/<模块>/<专题>.md`（非 `requirements.md`/`design.md`）时，在 `confirm requirements`/`check`/`accept` 强校验同模块主 `requirements.md` 存在且已引用该专题文件；
   - `DESIGN_SYNC_REQUIRED`：`standard` 代码任务在 `confirm design`/`check`/`accept` 强校验对应模块主 `design.md`（无模块引用时为顶层 `.tiller/specs/design.md` 或任意非空模块 `design.md`）存在、非空壳且相对基线已更新，或具备设计豁免。
4. **只读检查与受管规则同步**：`check` 零写盘并修正 `--requirement-file` 静默跳过 `writebackWarning` 的盲区；受管 `resources/` 与本仓 `.tiller/`、`AGENTS.md` 明确要求确认前主动披露拟新建/更新的全局 specs/design/cases 清单及专题挂链约定，保持必读字符 `<= 8000` 与版本 `0.5.0`。

### 失败处理

- 豁免开关与理由不成对、理由空白/超长/含敏感信息或与 specs 引用冲突时，在写盘前以 `INVALID_FLOW_INPUT` / `UNSAFE_RECORD` 拒绝。
- 三项门禁失败均在写入确认与提交前阻断，保留现有状态并输出具体缺失文件、主文件补链或豁免命令指引。
- 无 Git 基线导致 `changedFiles` 不可用时，模块 `design.md` 门禁降级为校验文件存在且非空壳（或已豁免）并保留提示。
- 已验收历史任务跳过三项新门禁，按 acceptance 证据复核。

### 取舍

- 选择卡在 `confirm`/`check`/`accept` 而非 `start`，避免与“禁默认分支直改 specs、须先 `start` 建 worktree 再补 specs”冲突。
- 选择「挂载/同步 或 显式理由豁免」而非一刀切强改 specs，兼顾全局事实完整与纯 bugfix/重构体验，同时由确认人审核豁免理由。
- 模块归属语义判断交由规则层（AI 检索披露 + 人工确认），CLI 仅执行确定性的路径、挂链、AC 与变更校验，不猜测源码路径与模块名映射。

### 影响与风险

- 既有测试夹具与 `scripts/package-smoke.mjs` 中使用 `start --requirement` 的非规格测试需补齐夹具规格挂载或显式测试豁免理由，不删除、跳过或弱化原断言。
- 必读 4 文件当前已 7981/8000 字符，需精炼受管文案并将细则落到 `activities/requirements.md` 与 `activities/design.md`，避免突破预算。
- `state.json` 保持 `version: 2` 向后兼容，资源与包版本保持 `0.5.0`。

### 验证入口

- `npm run lint`、`npm run typecheck`、`npm run build`
- `npm test`（含新增 `test/spec-sync-gate.test.mjs`）
- `npm run test:package`
