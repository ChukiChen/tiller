# 验收自检回显耗时与人工基线并在交付指引中顺带汇报

## 需求

需求来源：`.tiller/specs/modules/workflow/acceptance-effort-prompt.md`

### 使用场景

- 开发者在交付验收阶段希望直接看到本次任务的 AI 活跃执行耗时与系统默认人工开发基线工时及依据，默认直接沿用，偏差明显时顺手用 `--estimate` / `--complexity` 覆盖，不增加额外人工确认节点。

### 目标

- 在 `tiller check` 与 `inspectFlow` 返回结果中回显 `state.json` 已有的 `timing` 与 `effort`，保持严格只读。
- 在分发交付规则与工作入口指引（及本地受管镜像与摘要）中明确验收汇报时顺带展示 `timing` 与 `effort`，供可选覆盖。

### 业务范围

- 做：扩展技术自检返回值回显当前任务已记录的 `timing` 与 `effort`（历史无该字段时省略）；更新分发交付规则、入口指引、本地受管镜像及工程受管摘要；补充全局用例与回归测试。
- 不做：新增独立的人工工时确认门禁；在 `check` 中写盘或重算修改状态文件；修改包版本或资源契约（保持 `0.5.0`）。
- 假设：需求/设计阶段仅在遇到高难低代码量任务时按需提示 `--complexity`，默认工时复核放在交付验收阶段。

### 关键行为

- `tiller check` 与 `inspectFlow` 返回结果包含 `state.json` 已有的 `timing` 与 `effort` 字段，历史缺失时省略，且保持严格只读不修改任何文件。
- 交付规则与入口指引明确 AI 在交付验收汇报时顺带展示当前 `timing` 与 `effort` 基线，未调整则沿用默认，需要调整时带 `--estimate`/`--complexity` 执行 `accept`。
- 必读受管文档总字符数保持在 `8000` 字符以内，受管镜像与工程元信息摘要保持一致。

### 异常与边界

- 历史不含 `timing`/`effort` 的 `version: 2` 任务调用 `check` 时正常省略这两个字段，不报错。
- 受管文件改动须同步本地镜像与工程受管摘要，确保发布清单无受管漂移。

### 验收条件

- AC-1: tiller check 与 inspectFlow 返回结果包含 state.json 已有的 timing 与 effort（历史缺失时省略），且保持严格只读不修改文件
- AC-2: 交付规则与入口指引（含受管镜像与 project.json 摘要）明确验收汇报顺带展示 timing 与 effort 供可选 --estimate/--complexity 覆盖，不新增额外人工门禁且必读受管文档不超过 8000 字符
