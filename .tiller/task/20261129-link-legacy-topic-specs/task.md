# 补齐 workflow 与 verification 历史专题规格主文件索引

## 需求

### 使用场景

- 开发者或 AI 按模块主需求与主设计检索全局规格时，`.tiller/specs/modules/workflow/` 下有 28 个历史专题规格（20 个专题需求 + 8 个专题设计）、`.tiller/specs/modules/verification/` 下有 3 个历史专题规格尚未挂链到对应模块主文件，导致无法从模块入口一站式发现全部专题规格。

### 目标

- 在 `workflow` 模块主 `requirements.md`、`design.md` 以及 `verification` 模块主 `requirements.md` 中补齐统一「专题规格索引」章节，将全部 31 个历史存量专题文件按相对路径挂链并附简短主题说明。

### 业务范围

- 做：为 `workflow` 的 20 个未挂链历史专题需求和 `verification` 的 3 个历史专题需求在各自模块主 `requirements.md` 中补齐索引链接；为 `workflow` 的 8 个未挂链历史专题设计在模块主 `design.md` 中补齐索引链接；核验全部相对链接有效且不触犯 specs 业务可观察性检查（`CASE-159`）。
- 不做：改写历史专题文件正文内容；修改代码逻辑、版本号或受管资源；扩大到其他无存量专题的模块。
- 假设与待确认：仅使用相对文件名链接（如 `[标题](xxx.md)`），不在模块主 `requirements.md` 中引入仓库实现路径。

### 关键行为

- `workflow/requirements.md` 新增专题索引，完整覆盖全部 21 个专题需求文件（含既有 `spec-sync-gate.md` 与 20 个历史专题）。
- `workflow/design.md` 新增专题设计索引，完整覆盖全部 9 个专题设计文件（含既有 `spec-sync-gate-design.md` 与 8 个历史专题设计）。
- `verification/requirements.md` 新增专题索引，完整覆盖全部 3 个历史专题文件（`case-req-link.md`、`cross-language-case-adapter.md`、`git-hotpath-perf.md`）。

### 异常与边界

- 所有链接必须指向同目录下真实存在的 `.md` 文件，不得出现死链或重复漏项。
- 索引文案不得在 `requirements.md` 中引入仓库源码路径或技术实现契约（保持 `CASE-159` 通过）。

### 验收条件

- AC-1: workflow 与 verification 目录下所有历史专题需求文件均在各自模块主 requirements.md 中挂链并附简短说明
- AC-2: workflow 目录下所有历史专题设计文件均在模块主 design.md 中挂链并附简短说明
- AC-3: 补充索引不违反 specs 业务可观察性约束（CASE-159）且所有相对链接目标真实存在
