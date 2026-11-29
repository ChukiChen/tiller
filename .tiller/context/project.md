# tiller 项目背景

tiller 是一套开源的 AI 软件工程方法论与工具集，帮助开发者完成需求、设计、编码、测试、评审和发布工作，并用可核查的依据判断交付结果。CLI 命令名为 `tiller`。Codex 是主要开发 Agent，也是一等支持对象；tiller 自身也使用这套方法与资料约定开发。

## 当前状态

当前包与分发资源为 0.5.0，默认流程为 `start`、`resume`、`confirm`、`verify`、`check`、`accept`、`pr`、`merge`、`close` 和 `reopen`，评审、发布、过程卫生与统计分别使用 `review`、`release`、`doctor`、`stats`。小改动走“需求确认 → 实现 → 验证”，standard 代码任务增加设计确认；默认人工节点只有需求、设计和交付验收。

- 单次任务记录纯分离为 `.tiller/task/<id>/task.md`（纯人读需求与设计，无 HTML 注释元数据）与 `.tiller/task/<id>/state.json`（`version: 2`，按 11 种任务类型与 `small`/`standard` 冻结 `stages` 环节状态、确认、验证与评审事实，并可选记录全 Agent 兼容的闭环执行耗时 `timing`、多维度可覆盖人工基线 `effort` 及 `verifications[].durationMs`，不兼容旧注释格式）。确认记录对象、确认人、时间、基线和摘要，原话可选。6 类非代码任务按各自必需环节流转，不再硬绑定单元测试；`start`/`confirm`/`accept` 支持 `--complexity` 与 `--estimate` 显式指定复杂度或强制覆盖人工基线；`stats` 汇总 `state.json` 分布、环节健康度与耗时/基线/加速比效能指标，跳过无 `state.json` 的历史目录且缺失新字段的历史任务不污染均值。
- 任务阶段由记录事实推导。已验收即交付完成；`accept` 在 `pr` 前并随任务记录提交。合入后的 `close` 先验证跟踪记录、默认历史或平台 API 的合入证明，再清理本机 worktree 与 `.tiller/local/<id>/`，不改共享 `task.md`。未验收或已验收未合入任务终止用 `close --abandon`，只清理本机、不写共享记录或提交；清理后无记录可读属预期，不提示 reopen。
- merge/close 后 primary 不生成未跟踪 `.tiller/task/<id>/`，合入记录通过默认分支快进/pull 成为跟踪文件；`--requirement` 短目标会生成可确认的结构化需求骨架，`--requirement-file` 仍优先。
- 安装后的主路径统一使用 PATH、`npx` 或打包入口中的同一个 `tiller`。提交 scope 的全局/工作流名称不再误报缺失模块。
- `start` 在 `.tiller/local/<id>/worktrees/` 创建任务 worktree；workspace 另含 `management` 与各登记仓库路径。清单、开工前摘要和日志同为 `.tiller/local/<id>/` 的旁路。`close`/`--abandon` 强拆该任务 worktree，并清理整棵 `.tiller/local/<id>/`；cwd 位于待删 worktree 或任务目录时先切到 primary，本机删除或本地任务分支清理失败返回 `TASK_CLEANUP_FAILED`，不得假报完成。已验收 close 与 abandon 都只做本机清理，abandon 不写共享记录或提交。
- 有 Git HEAD 的 `init` 另建 `.tiller/local/<YYYYMMDD-tiller-init>/worktrees` 的 `chore/tiller-init` 基线并尝试 PR/MR；未合入时 `start` 默认阻断，可用 `--skip-init-gate`。基线只由人工合入，之后 `close <init-id>` 只清该本机目录。
- `.tiller/plans/` 保存大功能规划、任务条目和依赖；依赖未验收时阻塞开工。
- `.tiller/cases/` 保存跨任务测试设计，按模块和场景组织。新用例先写清前置条件、步骤、输入、预期结果和稳定 specs 需求，用 `case add --criterion AC-n` 关联该需求文件的验收条件，再由测试名引用稳定编号；历史“无”与 `task#AC` 只读。
- `verify` 自主执行声明的测试并核实报告；工作区按测试所属仓库选择运行器，准备命令在该仓库根执行，不能唯一归属时拒绝。Maven 从默认 `target/surefire-reports` 读取，Gradle 与 pytest 使用私有报告；无法本机执行时使用外部报告并写明理由，验收默认阻断，只有显式放行才可通过。缺陷修复保留基线失败先行和当前通过。
- 任务引用稳定 specs 时，引用路径与普通 `AC-n` 是验收真相源；新增或改写验收点未回写 specs 会被 `confirm`/`check`/`accept` 阻断。4 类代码任务（`feature`/`improvement`/`bugfix`/`migration`）在 `confirm`/`check`/`accept` 须关联稳定 specs（模块专题 specs 须在同模块主 `requirements.md` 挂链）或用 `--no-spec-change --spec-reason` 显式豁免，`standard` 代码任务同步校验对应模块主 `design.md` 已更新且非空壳或用 `--no-design-sync --design-reason` 显式豁免；豁免理由记入 `state.json` 可选 `specSync` 并绑定确认摘要，确认前须主动提示拟更新全局 specs/design/cases 清单。跨语言用例用可扫描入口挂 CASE、内部转调真实 runner，入口按 `node-test`、真实 Java 仓库按 junit 运行器配置。
- `check` 核对验收条件、用例、测试、当前验证、范围、测试弱化、记录安全和交付命名；评审阻塞未解决时阻断验收，规格或背景未回写只提示。
- `review` 记录独立评审发现，`release` 只读检查验收提交、版本、分发资源和范围清洁度；`pr` 默认从本地任务与 Git 生成五段说明，经平台 API 推送并创建真实 PR/MR，`--draft-only` 才只输出离线草稿。
- `merge` 经平台 API squash 合入并在成功后自动 close；close/merge 可从任务 worktree 根解析主工程根，先拆 worktree 再删本地与远端任务分支，远端 422 安静，重复 close 安全且不改共享 `task.md`。
- `doctor [path]` 自检初始化基线、默认分支 specs 脏改、残留任务分支，并从 active worktree 读取进行中任务检查 AC 缺口与数据模型；active 任务分支缺少记录或检查失败按严重项处理，warning 不阻断。
- 提交主题采用 `类型(模块): 中文摘要`，PR/MR 标题加任务编号，分支使用 `类型/任务编号[-描述]`；格式问题只提示。
- `init` 生成最小工程骨架和当前平台模板，`upgrade` 只刷新未修改的受管文件并兼容当前及直接兼容的上一资源契约。
- `init` 在创建目标目录或任何初始化产物前校验 PATH 上可执行的 `git`，有 Git HEAD 时再校验 origin 与平台 token；显式 `init --apply` 才依次 squash、证明、close 并快进 primary 默认分支，失败停在该步。验证 tree 摘要按 Git blob 内容规则归一文本换行并保留二进制字节，避免 Windows CRLF 假过期。

当前共享资料以 `.tiller/specs/`、`.tiller/context/`、`.tiller/cases/`、`.tiller/plans/` 和 `.tiller/task/` 为准；被替代的过程内容只从 Git 历史追溯。`project.json` 的 `resourceVersion`、包版本、CLI 版本和资源常量保持 0.5.0，功能开发不升版。运行器现含 `node-test`、`junit-maven`、`junit-gradle` 和 `pytest`；`upgrade --adopt` 可保留受管文件本地修改，`plan attach` 可补记已有任务的规划归属。

历史实现记录已迁入 `.tiller/task/`，当前入口只指向现存任务记录。

## 当前规划

[卫生收尾与发布准备](../plans/20261023-hygiene.md) 已确认。P-1～P-5 覆盖任务关闭、历史空 AC 决定、项目资料刷新、本地分支清理和 README 纯化；P-6 的版本发布准备（LICENSE、npm、CI、快速开始）保留为后续条目，本轮不实现。

## 目录

- `src/`：CLI、默认流程、规划、全局用例、交付命名、初始化基线、初始化和升级实现。
- `resources/`：分发入口、使用指引、规则和平台模板。
- `test/`：规则、契约、性能、集成和端到端测试。
- `.tiller/specs/`：当前总体与模块需求、设计和长期决定。
- `.tiller/context/`：项目背景和当前状态。
- `.tiller/cases/`：跨任务测试设计与回归用例。
- `.tiller/task/`：单次任务记录；`.tiller/plans/` 保存按需规划。

## 资料索引

- [总体需求](../specs/requirements.md)
- [总体设计](../specs/design.md)
- [决策记录](../specs/decisions.md)
- [初始化需求](../specs/modules/initialization/requirements.md) / [设计](../specs/modules/initialization/design.md)
- [工作流需求](../specs/modules/workflow/requirements.md) / [设计](../specs/modules/workflow/design.md)
- [验证需求](../specs/modules/verification/requirements.md) / [设计](../specs/modules/verification/design.md)
- [规范需求](../specs/modules/standards/requirements.md) / [设计](../specs/modules/standards/design.md)
- [全局用例说明](../cases/index.md)
