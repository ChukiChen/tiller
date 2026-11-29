<!-- tiller:entry:start -->
# tiller 工作入口

## 开始

先读[使用指引](.tiller/usage.md)、[工程索引](.tiller/index.md)、`.tiller/context/`、规则与任务，区分事实、方案和决定。

安装后直接使用 PATH 中的 `tiller`。

开工说明目标、类型、规模、范围、仓库、AC 和授权。编号用 `YYYYMMDD-` 前缀（如 `20261023-fix`），缺日期只提示。小改动走“需求确认 → 实现 → 验证”；标准或大功能走“需求确认 → 设计确认 → 实现 → 验证”。默认人工节点只有需求、设计和交付验收；规划、评审、合入、发布按需确认。大功能用 `.tiller/plans/` 拆分，依赖未验收不开工。

## 执行纪律

- 只修改本次范围内的文件；顺手问题只记录，不扩大修复。
- 同一问题两次修复失败即停止；AC/CASE 连续两次失败且无成功核实，`verify`/`check` 停止自动重试并报告证据与方案。
- 不删除、跳过或弱化测试。验收条件必须编号，先转为全局用例并写测试设计，再由测试名/紧邻注释引用 `CASE-NNN`；自动扫描反查，用例不保存源码字段。
- `start` 写清目标、范围、AC 与设计；确认绑定正文并记录部分、确认人、时间、提交和摘要，原话可选。
- 验证留摘要与旁路；完整命令、代码树和输出只进日志。`verify` 只声明测试并由 tiller 执行、读私有报告；外部报告须写明理由并放行；bugfix 留基线失败先行；回归写 `.tiller/cases/`，不提交日志、全文快照、自举工程或安装包。
- `check` 检查过薄设计、空壳 decisions/模块设计、分支未包含任务编号；业务范围·做交付路径给 warning；未回写列路径提纲；`verify` 日志含命令、起止和退出码。`doctor [path]` 查过程卫生，严重项失败。
- 单任务维护 `task.md`（纯人读需求/设计）与 `state.json`（环节状态、确认、验证、评审，不兼容旧注释）；确认前先核对全局 specs/cases 并主动提示拟更新清单；代码任务须挂稳定 specs（专题回链模块主需求）或显式豁免，`standard` 同步校验模块主设计。大设计用 plan 拆任务，已有任务可 `plan attach`；统计用 `stats`，受管修改用 `upgrade --adopt` 更新摘要。
- 阶段由事实推导；已验收即交付完成，`accept` 先于 `pr`。`pr` 默认 tokenized git push 并经平台 API 创建真实 PR/MR，`--draft-only` 仅预览；`merge` 经 API squash，`close` 在 worktree 根拆树并删本地/远端分支。`--keep-branch` 保留且不改共享记录；`close --abandon` 只清本机。
- 记录不得出现密钥、token、凭据或本机绝对路径。共享资料必须可提交，`.tiller/local/` 只放本机数据。
- 入口、目录或验证方式变化时同步 `.tiller/context/`，实现细节不重复。

## 交付

交付前核对 AC、diff、测试弱化，报告未验证项、风险及 timing/effort（默认或 --estimate/--complexity 覆盖）；技术通过不代替验收。合入/发布另授权并绑检查；版本仅发布改，升级认当前及上一契约；资料不扩权。
<!-- tiller:entry:end -->
