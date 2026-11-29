# workflow / interface

## CASE-011 默认帮助只展示默认工作流，旧审计命令不可用

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/rules/core.md#按目标选择流程`

### 前置条件

- 对应模块 workflow 的规格与运行环境可用。

### 步骤

1. 执行测试文件 `test/flow-cli.test.mjs` 中引用本用例的具名测试。
2. 核对实际结果与预期结果一致，且没有失败、跳过或伪造记录。

### 输入

- 按“默认帮助只展示默认工作流，旧审计命令不可用”的场景准备正常输入和必要的边界输入。

### 预期结果

测试通过，并且默认帮助只展示默认工作流，旧审计命令不可用。

## CASE-042 CLI JSON 版本输出形状和值稳定

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/rules/core.md#按目标选择流程`

### 前置条件

- 对应模块 workflow 的规格与运行环境可用。

### 步骤

1. 执行测试文件 `test/flow-cli.test.mjs` 中引用本用例的具名测试。
2. 核对实际结果与预期结果一致，且没有失败、跳过或伪造记录。

### 输入

- 按“CLI JSON 版本输出形状和值稳定”的场景准备正常输入和必要的边界输入。

### 预期结果

测试通过，并且CLI JSON 版本输出形状和值稳定。

## CASE-043 未知命令以退出码 2 返回稳定的 JSON 错误形状

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/rules/core.md#按目标选择流程`

### 前置条件

- 对应模块 workflow 的规格与运行环境可用。

### 步骤

1. 执行测试文件 `test/flow-cli.test.mjs` 中引用本用例的具名测试。
2. 核对实际结果与预期结果一致，且没有失败、跳过或伪造记录。

### 输入

- 按“未知命令以退出码 2 返回稳定的 JSON 错误形状”的场景准备正常输入和必要的边界输入。

### 预期结果

测试通过，并且未知命令以退出码 2 返回稳定的 JSON 错误形状。

## CASE-044 start 缺少需求或验收条件时退出码为 2 且不生成任务

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/rules/activities/requirements.md#本次需求`, `.tiller/rules/core.md#按目标选择流程`

### 前置条件

- 对应模块 workflow 的规格与运行环境可用。

### 步骤

1. 执行测试文件 `test/flow-cli.test.mjs` 中引用本用例的具名测试。
2. 核对实际结果与预期结果一致，且没有失败、跳过或伪造记录。

### 输入

- 按“start 缺少需求或验收条件时退出码为 2 且不生成任务”的场景准备正常输入和必要的边界输入。

### 预期结果

测试通过，并且start 缺少需求或验收条件时退出码为 2 且不生成任务。

## CASE-047 check 汇总模块用例、场景并提示本次相关回归

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/rules/core.md#测试与验证资料`

### 前置条件

- 对应模块 workflow 的规格与运行环境可用。

### 步骤

1. 执行测试文件 `test/flow-cli.test.mjs` 中引用本用例的具名测试。
2. 核对实际结果与预期结果一致，且没有失败、跳过或伪造记录。

### 输入

- 按“check 汇总模块用例、场景并提示本次相关回归”的场景准备正常输入和必要的边界输入。

### 预期结果

测试通过，并且check 汇总模块用例、场景并提示本次相关回归。

## CASE-061 规划确认可省略用户原话

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：20261022-round9#AC-1
- 需求：`.tiller/specs/modules/workflow/requirements.md#3-规划拆分`

### 前置条件

- 对应模块 workflow 的规格与运行环境可用。

### 步骤

1. 执行测试文件 `test/flow-cli.test.mjs` 中引用本用例的具名测试。
2. 核对实际结果与预期结果一致，且没有失败、跳过或伪造记录。

### 输入

- 按“规划确认可省略用户原话”的场景准备正常输入和必要的边界输入。

### 预期结果

测试通过，并且规划确认可省略用户原话。

## CASE-068 PR 草稿包含标题、五段说明、AC 状态与建议分支

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：20261022-round11#AC-3
- 需求：`.tiller/specs/modules/workflow/requirements.md#5-提交与-prmr-草稿`

### 前置条件

- 对应模块 workflow 的规格与运行环境可用。

### 步骤

1. 执行测试文件 `test/pr.test.mjs` 中引用本用例的具名测试。
2. 核对实际结果与预期结果一致，且没有失败、跳过或伪造记录。

### 输入

- 按“PR 草稿包含标题、五段说明、AC 状态与建议分支”的场景准备正常输入和必要的边界输入。

### 预期结果

测试通过，并且PR 草稿包含标题、五段说明、AC 状态与建议分支。

## CASE-069 提交主题不合规只提示并跳过合并提交

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：20261022-round11#AC-1
- 需求：`.tiller/specs/modules/workflow/requirements.md#5-提交与-prmr-草稿`

### 前置条件

- 对应模块 workflow 的规格与运行环境可用。

### 步骤

1. 执行测试文件 `test/pr.test.mjs` 中引用本用例的具名测试。
2. 核对实际结果与预期结果一致，且没有失败、跳过或伪造记录。

### 输入

- 按“提交主题不合规只提示并跳过合并提交”的场景准备正常输入和必要的边界输入。

### 预期结果

测试通过，并且提交主题不合规只提示并跳过合并提交。

## CASE-070 分支名建议与校验遵循类型和任务编号

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：20261022-round11#AC-2
- 需求：`.tiller/specs/modules/workflow/requirements.md#5-提交与-prmr-草稿`

### 前置条件

- 对应模块 workflow 的规格与运行环境可用。

### 步骤

1. 执行测试文件 `test/pr.test.mjs` 中引用本用例的具名测试。
2. 核对实际结果与预期结果一致，且没有失败、跳过或伪造记录。

### 输入

- 按“分支名建议与校验遵循类型和任务编号”的场景准备正常输入和必要的边界输入。

### 预期结果

测试通过，并且分支名建议与校验遵循类型和任务编号。

## CASE-073 提交主题校验类型、模块、中文摘要与任务链接

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：20261022-round11#AC-1
- 需求：`.tiller/specs/modules/workflow/requirements.md#5-提交与-prmr-草稿`

### 前置条件

- 对应模块 workflow 的规格与运行环境可用。

### 步骤

1. 执行测试文件 `test/pr.test.mjs` 中引用本用例的具名测试。
2. 核对实际结果与预期结果一致，且没有失败、跳过或伪造记录。

### 输入

- 按“提交主题校验类型、模块、中文摘要与任务链接”的场景准备正常输入和必要的边界输入。

### 预期结果

测试通过，并且提交主题校验类型、模块、中文摘要与任务链接。

## CASE-075 PR 标题由范围首个模块组成并支持省略

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：20261022-round12#AC-1
- 需求：`.tiller/specs/modules/workflow/requirements.md#5-提交与-prmr-草稿`

### 前置条件

- 对应模块 workflow 的规格与运行环境可用。

### 步骤

1. 执行测试文件 `test/pr.test.mjs` 中引用本用例的具名测试。
2. 核对实际结果与预期结果一致，且没有失败、跳过或伪造记录。

### 输入

- 按“PR 标题由范围首个模块组成并支持省略”的场景准备正常输入和必要的边界输入。

### 预期结果

测试通过，并且PR 标题由范围首个模块组成并支持省略。

## CASE-076 建议分支描述按参数、任务元数据和当前分支优先

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：20261022-round12#AC-2
- 需求：`.tiller/specs/modules/workflow/requirements.md#5-提交与-prmr-草稿`

### 前置条件

- 对应模块 workflow 的规格与运行环境可用。

### 步骤

1. 执行测试文件 `test/pr.test.mjs` 中引用本用例的具名测试。
2. 核对实际结果与预期结果一致，且没有失败、跳过或伪造记录。

### 输入

- 按“建议分支描述按参数、任务元数据和当前分支优先”的场景准备正常输入和必要的边界输入。

### 预期结果

测试通过，并且建议分支描述按参数、任务元数据和当前分支优先。

## CASE-080 PR 关联任务为纯文本且文案兼容 PR 与 MR

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：20261022-round12#AC-5
- 需求：`.tiller/specs/modules/workflow/requirements.md#5-提交与-prmr-草稿`

### 前置条件

- 对应模块 workflow 的规格与运行环境可用。

### 步骤

1. 执行测试文件 `test/pr.test.mjs` 中引用本用例的具名测试。
2. 核对实际结果与预期结果一致，且没有失败、跳过或伪造记录。

### 输入

- 按“PR 关联任务为纯文本且文案兼容 PR 与 MR”的场景准备正常输入和必要的边界输入。

### 预期结果

测试通过，并且PR 关联任务为纯文本且文案兼容 PR 与 MR。

## CASE-083 PR 验证结果按 AC 使用普通嵌套列表

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：20261022-round13#AC-3
- 需求：`.tiller/specs/modules/workflow/requirements.md#5-提交与-prmr-草稿`

### 前置条件

- 对应模块 workflow 的规格与运行环境可用。

### 步骤

1. 执行测试文件 `test/pr.test.mjs` 中引用本用例的具名测试。
2. 核对实际结果与预期结果一致，且没有失败、跳过或伪造记录。

### 输入

- 按“PR 验证结果按 AC 使用普通嵌套列表”的场景准备正常输入和必要的边界输入。

### 预期结果

测试通过，并且PR 验证结果按 AC 使用普通嵌套列表。

## CASE-086 verify 只执行并记录同一命令，拒绝旧拆分参数

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：20261022-round14#AC-1
- 需求：`.tiller/specs/modules/workflow/requirements.md#flow-24-在各环节形成测试依据并保存执行事实`

### 前置条件

- 对应模块 workflow 的规格与运行环境可用。

### 步骤

1. 执行测试文件 `test/verification-integrity.test.mjs` 中引用本用例的具名测试。
2. 核对实际结果与预期结果一致，且没有失败、跳过或伪造记录。

### 输入

- 按“verify 只执行并记录同一命令，拒绝旧拆分参数”的场景准备正常输入和必要的边界输入。

### 预期结果

测试通过，并且verify 只执行并记录同一命令，拒绝旧拆分参数。

## CASE-090 standard 开工必须声明范围，small 默认仓库根

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：20261022-round14#AC-5
- 需求：`.tiller/specs/modules/workflow/requirements.md#2-开始与接续`

### 前置条件

- 对应模块 workflow 的规格与运行环境可用。

### 步骤

1. 执行测试文件 `test/verification-integrity.test.mjs` 中引用本用例的具名测试。
2. 核对实际结果与预期结果一致，且没有失败、跳过或伪造记录。

### 输入

- 按“standard 开工必须声明范围，small 默认仓库根”的场景准备正常输入和必要的边界输入。

### 预期结果

测试通过，并且standard 开工必须声明范围，small 默认仓库根。

## CASE-092 自主执行并记录实际测试命令

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：20261022-round15#AC-1
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 对应模块 workflow 的规格与运行环境可用。

### 步骤

1. 执行测试文件 `test/verification-integrity.test.mjs` 中引用本用例的具名测试。
2. 核对实际结果与预期结果一致，且没有失败、跳过或伪造记录。

### 输入

- 按“自主执行并记录实际测试命令”的场景准备正常输入和必要的边界输入。

### 预期结果

测试通过，并且自主执行并记录实际测试命令。

## CASE-101 verify case 执行全部覆盖测试

- 类型：interface
- 优先级：high
- 模块：workflow
- 关联 AC：20261022-round16#AC-4
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 任务需求已确认，用例关联当前任务 AC，且至少两个测试名引用该用例。

### 步骤

1. 运行 verify <任务> --case CASE 编号。
2. 检查执行条目、用例编号和私有报告核实状态。

### 输入

- 一个用例被两个通过的 node:test 测试覆盖。

### 预期结果

tiller 依次自主执行两个测试，写入全部条目并经私有报告核实为通过；--case 与 --test、--criterion 语义兼容。

## CASE-105 发布清单可执行并纳入检查

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：20261022-round17#AC-2
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 任务已验收，项目具备 README、包元数据或非 npm 项目说明。

### 步骤

1. 运行 release 门禁，并查看 check 返回的发布清单。

### 输入

- 干净且满足发布准备的项目；以及缺失 README 或存在未提交范围改动的项目。

### 预期结果

release 逐项给出 pass/fail/na 并以未通过项决定退出状态；check 同时展示发布清单。

## CASE-107 从需求文件开始任务

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：20261022-round17#AC-4
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 工程内存在非空需求 Markdown，任务尚未创建。

### 步骤

1. 使用 start --requirement-file 读取需求文件。

### 输入

- 合法相对路径、越界路径、绝对路径和空文件。

### 预期结果

合法文件内容进入结构化需求并记录来源；非法路径或空文件明确报错。

## CASE-112 外部旧仓 work 仅作只读遗留读取

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：20261023-migrate-work#AC-3
- 需求：`.tiller/specs/modules/workflow/requirements.md#2-开始与接续`

### 前置条件

- 测试工程保留 .tiller/work/<id>/work.md，但没有同 id task

### 步骤

1. 运行 resume 并启动当前 task，随后检查旧文件字节

### 输入

- 旧 work 记录与当前 task 并存

### 预期结果

旧 work 不出现在当前任务列表，内容保持只读，当前 task 正常发现

## CASE-155 默认工作流源码使用 flow 命名而非 lite

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 默认工作流源码和旧模块文件可检查

### 步骤

1. 读取 flow 源码并检查 lite 文件

### 输入

- src/flow.ts 与 src/lite.ts

### 预期结果

startFlow 导出存在，旧 lite 模块不存在且源码不含 lite 标识

## CASE-183 分支名缺少任务编号时 check 明确提示

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：20261023-flow-hardening-wave2#AC-3
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 任务已在执行且当前分支不是 main/master

### 步骤

1. 切到不含任务编号的分支后运行 check

### 输入

- feat/flow-hardening 分支

### 预期结果

check warning 指出当前分支未包含当前任务编号，并给出类型/任务编号格式

## CASE-184 usage、help 与 AGENTS 覆盖本波约定

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：20261023-flow-hardening-wave2#AC-3
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 分发资源与受管入口已同步

### 步骤

1. 读取 help、usage 与 AGENTS 入口区段

### 输入

- 当前 0.5.0 资源

### 预期结果

公开入口简述过薄检查、日志可读内容和分支命名约定

## CASE-186 check 给出规格与背景回写路径及提纲

- 类型：interface
- 优先级：high
- 模块：workflow
- 关联 AC：20261024-gap-closure#AC-1
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 任务已有有效需求确认与改动

### 步骤

1. 在临时工程创建任务并修改业务文件
2. 运行 check 并读取 warnings

### 输入

- 包含 src 或模块改动的任务

### 预期结果

基线后未回写 specs/context 时，check 警告列出可定位路径与简短提纲，且不单独阻断 accept

## CASE-192 结构化需求模板分离业务范围与交付路径

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：20261024-doc-templates#AC-2
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 对应模块与运行环境可用。

### 步骤

1. 执行覆盖本用例的测试。
2. 核对实际结果与预期结果一致。

### 输入

- 按用例描述准备正常输入及必要的边界输入。

### 预期结果

start 生成使用场景、目标、业务范围、关键行为、异常与边界、验收条件；业务范围不含 target 路径，路径只进入 meta.scope

## CASE-197 workspace 模式 start 镜像管理仓与业务仓布局

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：20261024-task-worktrees#AC-2
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 管理仓与业务仓均为有提交的 Git 仓库

### 步骤

1. 初始化 workspace 并执行 start
2. 核对 management、repositories/<id> 与分支名

### 输入

- 至少两个已登记业务仓

### 预期结果

管理仓检出到 management，各业务仓检出到其登记 path；各仓同名任务分支，task.md 仍在管理主树

## CASE-201 验证段以人读摘要渲染并在旁路保留机器证据

- 类型：interface
- 优先级：high
- 模块：workflow
- 关联 AC：20261024-slim-verify-render#AC-1
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 任务已完成一次由 tiller 执行的验证

### 步骤

1. 读取 task.md 的验证段

### 输入

- 已核实的 node-test 验证记录

### 预期结果

人读段含条件、测试、用例、结果、来源、核实、日志、短提交与时间，不含命令、退出码、reporter 路径或树摘要；旁路含命令、退出码、树和全量提交

## CASE-204 新确认段为紧凑表并保留机器旁路

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：20261024-taskmd-cleanup#AC-1
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 任务存在待确认的结构化正文

### 步骤

1. 执行 confirm 写入需求确认
2. 读取 task.md 的确认段并重新 resume

### 输入

- 带确认人和可选原话的需求确认

### 预期结果

确认段为部分|确认人|时间|短提交|原话的 Markdown 表，并有可还原 gate/object/subject/commit/by/quote/at 的 tiller-confirm:v1 旁路；确认摘要校验保持有效

## CASE-207 需求设计模板与规则去噪保钉

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：20261024-taskmd-cleanup#AC-3
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 新建 standard 任务且已初始化受管规则

### 步骤

1. 读取 start 生成的需求和设计注释
2. 读取 resources 与 .tiller/rules 的 QUALITY-DOC、ACT-REQ、ACT-DES

### 输入

- 包含交付范围和验证入口的任务

### 预期结果

注释与规则强调业务约束，避免交付路径枚举、长命令菜谱和 specs 全文复述；默认模板仍缺业务正文，空壳确认继续被拒绝，AC 与确认门禁保留

## CASE-208 slug 已是任务编号后缀时分支不双拼

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：20261024-taskmd-cleanup#AC-4
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 任务编号已包含描述，start 或 pr 再传相同 slug

### 步骤

1. 生成建议分支并创建任务 worktree
2. 核对 worktree 路径

### 输入

- id 为 20261024-slim-verify-render，slug 为 slim-verify-render 或有额外描述

### 预期结果

slug 是任务编号的 -<slug> 后缀时分支为 类型/任务编号；额外描述仍追加；worktree 路径只使用任务编号一次

## CASE-209 project 任务本机目录按任务聚合

- 类型：interface
- 优先级：high
- 模块：workflow
- 关联 AC：20261026-local-task-layout#AC-1
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- Git 工程已初始化且基线已提交

### 步骤

1. start 一个 project 任务

### 输入

- 任务编号为 20261026-layout-project

### 预期结果

git worktree 位于 .tiller/local/<id>/worktrees，worktrees.json、pre-existing.json 与 logs 同属 .tiller/local/<id>

## CASE-215 文档与规格写明任务本机目录布局与 close 生命周期

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：20261026-local-task-layout#AC-4
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 受管 usage/rules 与 workflow specs 已随本任务更新

### 步骤

1. 阅读 usage、core/delivery 规则与 workflow requirements/design、decisions
2. 确认写路径与 close 清理语义与实现一致

### 输入

- 按用例描述准备正常输入及必要的边界输入。

### 预期结果

usage、rules、workflow specs 与 decisions 描述 .tiller/local/<id>/ 聚合布局，以及 close/abandon 删除整棵任务目录

## CASE-220 交付文档写明 pr 前提交任务记录

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：20261026-pr-task-sync#AC-2
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 受管 usage、delivery 规则与长期决定已更新

### 步骤

1. 阅读 usage、delivery 与 decisions

### 输入

- 按任务交付流程阅读文档

### 预期结果

文档写明 verify/check 与 cases/specs 回写后先提交任务记录再 pr，合入后收尾修改需另提交

## CASE-222 全量质量门禁通过且版本保持 0.5.0

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：20261026-pr-task-sync#AC-4
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 实现与文档已合入本分支

### 步骤

1. 读取 package.json 与 README 版本
2. 断言为 0.5.0 且 PR 相关测试存在

### 输入

- 按用例描述准备正常输入及必要的边界输入。

### 预期结果

package.json 与 README 版本为 0.5.0；定向 pr 测试与 package-smoke 覆盖门禁相关断言

## CASE-225 交付文档固化合入后冻结约定

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：20261026-post-merge-freeze#AC-3
- 需求：`.tiller/specs/modules/workflow/requirements.md#flow-35-prmr-前同步任务记录`

### 前置条件

- usage、delivery 规则、workflow 规格与 decisions 已更新

### 步骤

1. 阅读 usage、delivery、workflow requirements/design 与 decisions

### 输入

- 按标准交付链阅读文档

### 预期结果

文档写明 accept 在 pr 前、合入即交付完成、合入后 close 只清 local 且不再改写共享 task.md，且不再要求合入后 accept 或另作收尾提交

## CASE-227 版本保持 0.5.0 且质量门禁覆盖冻结行为

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：20261026-post-merge-freeze#AC-5
- 需求：`.tiller/specs/modules/workflow/requirements.md#7-验收方向`

### 前置条件

- 实现、文档与用例已更新

### 步骤

1. 读取版本并运行全量 build、lint、typecheck、test 与 test:package

### 输入

- 本任务分支

### 预期结果

package.json 与 README 版本保持 0.5.0，全量质量命令通过且测试引用冻结行为用例

## CASE-231 start 初始化基线未合入时阻断并支持跳过

- 类型：interface
- 优先级：high
- 模块：workflow
- 关联 AC：20261026-init-baseline#AC-3
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- project.json 含未合入的 initBaseline

### 步骤

1. 默认运行 start
2. 使用 --skip-init-gate 重试
3. 将初始化提交合入 HEAD 后再次 start

### 输入

- 待合入、跳过和已合入三种状态

### 预期结果

未合入默认返回 INIT_BASELINE_PENDING；--skip-init-gate 放行并警告；commit 成为 HEAD 祖先、存在 local merged marker 或平台按 tip 确认合入后放行

## CASE-234 README 面向最终用户的介绍与快速开始

- 类型：interface
- 优先级：high
- 模块：workflow
- 关联 AC：20261026-readme-merge-close#AC-1
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 仓库根 README 可读取

### 步骤

1. 读取 README 的结构与关键文案

### 输入

- 根目录 README.md

### 预期结果

README 只保留介绍与快速开始，包含安装包安装、初始化 PR 标题、合入后 git pull、用 AI 开发功能与用户关键确认；合入与本机清理由 AI 按约定完成，不展开 merge/close 手敲细节；不含决策、npm 未发布或维护者资料堆砌

## CASE-251 文档与 help 以 token/API 为主并记录 push 选择

- 类型：interface
- 优先级：high
- 模块：workflow
- 关联 AC：20261026-api-remote-ops#AC-1, 20261026-api-remote-ops#AC-4
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 实现、资源和 decisions 已更新

### 步骤

1. 读取 README、usage、core、delivery、CLI help 与 decisions
2. 核对镜像和关键词

### 输入

- resources、.tiller 与 src/cli.ts 的当前文本

### 预期结果

README/usage/core/delivery/CLI help 说明 GitHub/GitLab token 环境变量与 REST API，不以安装平台 CLI 为主路径；resources 与 .tiller 镜像一致；decisions 写明 GitHub 纯 Git Data API 与 GitLab tokenized HTTPS git push 的传输回退

## CASE-252 API 远端操作保持 0.5.0 且打包模块同步

- 类型：interface
- 优先级：high
- 模块：workflow
- 关联 AC：20261026-api-remote-ops#AC-4
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 实现、用例和文档已完成

### 步骤

1. 读取版本与 package-smoke expectedModules
2. 运行全量质量命令并核对 CASE-048 用例总数和模块分布

### 输入

- 本任务分支与临时 npm 缓存

### 预期结果

package.json、project.json 与 CLI 版本均为 0.5.0；发行包以 platform-api 替换 platform-cli；全量 build、lint、typecheck、test、test:package 通过且 CASE-048 计数同步

## CASE-257 merge 与 close 的 --keep-branch 保留本地远端分支

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：20261026-flow-stability#AC-2
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 任务或初始化分支存在本地与远端。

### 步骤

1. 分别以 --keep-branch 运行 merge 与 close。

### 输入

- 用户显式要求保留分支。

### 预期结果

合入或收尾成功，本地与远端分支均保留，其余本机清理照常。

## CASE-265 start requirement-file 保留多行并含需求来源

- 类型：interface
- 优先级：high
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 工程内存在非空相对路径需求文件

### 步骤

1. 用 --requirement-file 启动任务
2. 读取 task.md 需求段

### 输入

- 结构化或多行需求文件与 --criterion

### 预期结果

start --requirement-file 后 task 需求保留多行结构并含需求来源路径，可追溯稳定需求

## CASE-269 requirement-file 拒绝 local 且 specs 多行保留

- 类型：interface
- 优先级：high
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/requirements.md`, `.tiller/specs/modules/verification/case-req-link.md`

### 前置条件

- 对应模块与运行环境可用。

### 步骤

1. 执行覆盖本用例的测试。
2. 核对实际结果与预期结果一致。

### 输入

- 按用例描述准备正常输入及必要的边界输入。

### 预期结果

指向 .tiller/local 需求文件时失败并提示迁入 specs；指向 specs 时保留多行且需求来源为 specs 路径

## CASE-270 start 与骨架首节标题为使用场景

- 类型：interface
- 优先级：high
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/req-scene-heading.md`

### 前置条件

- 已安装当前 tiller 构建

### 步骤

1. 运行 start 或读取骨架模板
2. 核对首节标题与校验键

### 输入

- 新任务或 init 骨架

### 预期结果

渲染与 init 骨架首节为「使用场景」，REQUIREMENT_SECTIONS 与确认校验列表第一节为「使用场景」

## CASE-273 验收条件标题仅为验收条件不含稳定二字

- 类型：interface
- 优先级：high
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/ac-criteria-link.md`

### 前置条件

- 工程已 init；可 start 或读骨架

### 步骤

1. 查看 init 骨架、start 渲染与相关模板中的验收条件标题

### 输入

- 新建任务或读取 specs/requirements 骨架

### 预期结果

标题为「验收条件」，不出现「验收条件（稳定）」

## CASE-284 pr draft-only 仅输出草稿不联网

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/flow-exec-stability.md`

### 前置条件

- 对应模块与运行环境可用。

### 步骤

1. 运行 tiller pr <id> --draft-only

### 输入

- 按用例描述准备正常输入及必要的边界输入。

### 预期结果

draft-only 只生成五段草稿与建议分支，不调用创建 PR API

## CASE-292 pr 机器友好输出

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/dogfood-hygiene.md`

### 前置条件

- 任务已验收且记录已提交

### 步骤

1. 执行 tiller pr 带 json 标志与 draft-only

### 输入

- 按用例描述准备正常输入及必要的边界输入。

### 预期结果

json 或非 TTY 输出含 url/number/branch 等稳定字段；TTY 可读；draft-only 不联网

## CASE-297 任务根解析集中单一入口

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/worktree-task-truth.md`

### 前置条件

- 对应模块与运行环境可用。

### 步骤

1. 执行覆盖本用例的测试。
2. 核对实际结果与预期结果一致。

### 输入

- 按用例描述准备正常输入及必要的边界输入。

### 预期结果

任务根与 --path/cwd 解析集中在 resolveTaskCheckout，相关任务命令源码均引用该入口且不再自行 path.resolve(rootInput)

## CASE-298 GitHub 推送默认优先 tokenized git

- 类型：interface
- 优先级：high
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/git-push-prefer.md`, `.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- GitHub origin 可解析，token 已设置，任务已验收且记录已提交

### 步骤

1. 运行 `tiller pr <id>`，观察本地 Git 推送与平台 HTTP 请求
2. 检查推送结果和 PR 创建通道

### 输入

- 本地任务分支、GitHub mock 与 tokenized git push

### 预期结果

推送结果为 `tokenized-git` 且远端分支与本地提交一致；不调用 Git Data API 的 blob/tree/commit/ref 上传；PR 创建仍走 GitHub REST API；仅 git 推送失败时才尝试 Git Data API 回退

## CASE-300 已有稳定 specs 的实现任务不产生泛化回写提示

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/git-push-prefer.md`, `.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- feature 任务通过 `--requirement-file` 引用已有 `.tiller/specs/` 稳定需求

### 步骤

1. 基线后只修改实现文件并提交
2. 运行 `tiller check <id>` 并读取 warnings

### 输入

- 已有稳定需求文件、实现改动与任务记录

### 预期结果

check 不出现“未检测到任务基线后 .tiller/specs/ 或 .tiller/context/ 回写”的泛化提示；未引用稳定需求的普通任务仍保留 CASE-186 的可定位回写提醒

## CASE-301 PR 脏记录区分 worktree 与 primary 且重复验收重查当前树

- 类型：interface
- 优先级：high
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/git-push-prefer.md`, `.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 任务已在 worktree 验收，primary 可能存在残留任务记录副本

### 步骤

1. 在 worktree 留下任务范围内的未提交记录，并在 primary 留下残留副本
2. 运行 `tiller pr <id> --draft-only` 检查错误信息并确认副本仍存在
3. 修改已验收代码后重复运行 `tiller accept <id>`
4. 用多行 `--requirement` 启动任务

### 输入

- worktree/primary 双份记录、验收后代码改动与多行需求文本

### 预期结果

`PR_TASK_RECORDS_DIRTY` 分别标明当前任务检出（worktree）与 primary 主检出（残留副本），提示人工提交或清理且不删除文件；重复验收按当前代码树重新核实并阻断过期验证；多行 `--requirement` 明确指向 `--requirement-file`

## CASE-304 requirement 仅短目标并导向 requirement-file

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/soft-friction-rootfixes.md`

### 前置条件

- tiller CLI 已安装

### 步骤

1. 用含换行的 --requirement 调用 start
2. 核对错误与 help/usage 文案

### 输入

- 多行 requirement 字符串

### 预期结果

多行 --requirement 失败且文案导向 --requirement-file；help/usage 标明短目标定位

## CASE-312 commit scope 不误报全局或工作流 scope

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/hygiene-invariants.md`

### 前置条件

- 任务包含 feat(specs)、feat(workflow) 与真实缺失模块的提交

### 步骤

1. 运行 check 并读取提交信息规范 warnings

### 输入

- 全局/workflow scope 与不存在的模块 scope

### 预期结果

specs/workflow 等约定 scope 不产生模块缺失提示；不存在的真实模块 id 仍提示模块不在 specs/modules

## CASE-325 全局 specs 任务 PR 标题使用 specs scope

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/hygiene-invariants.md#2026-10-28-整包收口不变式`

### 前置条件

- 任务范围为 `.tiller/specs` 与 `.tiller/cases`，正文引用某个具体模块的 specs 路径。

### 步骤

1. 运行 `tiller pr <id> --draft-only`。
2. 读取标题 scope 与 warnings。

### 输入

- 全局规格任务及其正文中的模块路径引用。

### 预期结果

标题使用 `feat(specs):`，不因正文提到模块名误推为模块 scope；实现任务仍可从 requirement-file 或显式模块范围推导模块。

## CASE-326 check 非阻断模块提示合并去重

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/hygiene-invariants.md#2026-10-28-整包收口不变式`

### 前置条件

- 改动涉及一个没有场景覆盖、但已有 CASE 的模块。
- 用例库同时产生“未覆盖”和“建议回归”提示。

### 步骤

1. 运行 `tiller check <id>`。
2. 读取 warnings。

### 输入

- 有模块用例、无场景覆盖的模块改动。

### 预期结果

同一模块的覆盖缺失与回归建议合并为一条可定位提示；重复文案不重复出现，`ready` 判定不受影响。

## CASE-334 受管 rules 说明 tip/平台 PR 与 local/CLI effective

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 已安装受管 core 与 delivery 规则

### 步骤

1. 扫描规则正文中的初始化合入证明措辞

### 输入

- resources 与项目内受管规则副本

### 预期结果

规则只说明 expected tip、平台已合入 PR/MR、local marker 与 CLI effective，不出现写回 merged 指向 tracked 元信息的旧表达

## CASE-343 受管文案同步 specs AC 语义且版本保持 0.5.0

- 类型：interface
- 优先级：high
- 模块：workflow
- 关联 AC：AC-1
- 需求：`.tiller/specs/modules/workflow/requirements.md#验收条件`

### 前置条件

- 分发 resources 与工程自身 `.tiller` 受管资料可读取。

### 步骤

1. 检查 rules、usage、CASE 说明与相关 specs 对新建用例关联 AC 的表述。
2. 检查 CLI、package 与 `project.json` 的资源版本。

### 输入

- 当前 0.5.0 工作树与分发资源。

### 预期结果

文档说明新建用例使用 specs 路径作用域的 `AC-n`，历史 `无`/`task#AC` 可读；不再要求新用例固定写「无」；CLI、包与资源版本保持 0.5.0。

## CASE-335 规格溢出阻断确认与交付并在回写后恢复

- 类型：interface
- 优先级：high
- 模块：workflow
- 关联 AC：AC-1, AC-3
- 需求：`.tiller/specs/modules/workflow/specs-overflow-gate.md`

### 前置条件

- 任务通过 `--requirement-file` 引用稳定 specs，随后任务正文新增了 specs 未覆盖的验收点。

### 步骤

1. 运行 `tiller confirm <id> requirements`、`tiller check <id>` 和 `tiller accept <id>`。
2. 把新增验收点回写引用 specs，再重新确认需求。

### 输入

- 只存在于任务正文的新增 AC-n 与原有引用 specs。

### 预期结果

确认、check 与 accept 都阻断并指出规格溢出、回写路径和重新确认要求；回写 specs 后 requirements 确认通过，不自动改写全局文件。

## CASE-336 规格门禁以引用路径和 AC-n 正文为真相源

- 类型：interface
- 优先级：high
- 模块：workflow
- 关联 AC：AC-2
- 需求：`.tiller/specs/modules/workflow/specs-overflow-gate.md`

### 前置条件

- 任务正文引用 specs 路径，并声明验收条件。

### 步骤

1. 分别使用不存在 specs 路径、引用 specs 中不存在的 AC-n、以及同编号但正文不同的任务 AC 运行确认或 check。

### 输入

- 缺失路径、未挂载 AC 与正文差异三类输入。

### 预期结果

三类输入都失败并给出可定位原因；门禁只认任务引用的 specs 路径与其 AC-n，不引入不存在的 AC 或无法挂载的验收点。

## CASE-337 已验收历史按 acceptance 证据复核而不追溯失败

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：AC-3
- 需求：`.tiller/specs/modules/workflow/specs-overflow-gate.md`

### 前置条件

- 任务在规格门禁下完成验证与验收，之后引用 specs 内容发生变化。

### 步骤

1. 运行 `tiller check <id>`。

### 输入

- 有效 acceptance 提交与后续变化的 specs 工作区。

### 预期结果

check 继续按 acceptance 证据复核，不把后续 specs 变化报成追溯性规格溢出，也不改写旧确认；重新验收仍按当前树重查。

## CASE-352 Windows .cmd 启动契约保留可执行文件与参数边界

- 类型：interface
- 优先级：high
- 模块：workflow
- 关联 AC：AC-2
- 需求：`.tiller/specs/modules/workflow/abandon-parent-cwd-pack.md`

### 前置条件

- junit-maven runner 已构造包含精确选择器并由默认 Surefire 报告取证的命令

### 步骤

1. 在不依赖 Windows 原生工具的环境断言 invocation 可执行文件、参数数组与外层引用契约
2. 在 Windows 通过同一入口启动临时 .cmd fixture 并记录实际 argv

### 输入

- 含空格、&、$、报告目录和 Class#method 的参数，以及无法安全表达的控制字符参数

### 预期结果

Windows invocation 将 mvn.cmd 与各 argv 作为完整边界交给 cmd.exe，仅有一层命令解释器外层引用；Class#method 选择器和参数顺序不变，无法安全表达的参数在启动前稳定拒绝

## CASE-357 Windows cmd 外层与参数边界

- 类型：interface
- 优先级：high
- 模块：workflow
- 关联 AC：AC-2
- 需求：`.tiller/specs/modules/workflow/abandon-parent-cwd-pack.md`

### 前置条件

- Windows 语义下调用 .cmd/.bat

### 步骤

1. 构造含空格、&、$HOME、字面双引号的参数并检查命令串

### 输入

- mvn.cmd 与批处理 fixture

### 预期结果

可执行文件与每个参数边界精确，不出现未闭合引号和 b" "$HOME"" 残片；Linux argv 不变

## CASE-360 specs-only 范围 PR 推 specs 模块

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：AC-6
- 需求：`.tiller/specs/modules/workflow/abandon-parent-cwd-pack.md`

### 前置条件

- 任务范围仅含 .tiller/specs 和 .tiller/cases

### 步骤

1. 生成 PR 草稿并检查模块与标题

### 输入

- 正文提到 greeting 的规格任务

### 预期结果

模块与标题使用 specs，不误推 greeting

## CASE-361 case add 从 input-file 读取字面双引号

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：AC-6
- 需求：`.tiller/specs/modules/workflow/abandon-parent-cwd-pack.md`

### 前置条件

- 任务需求确认有效且模块存在

### 步骤

1. 用 --input-file 登记含双引号、空格和命令样式的文本

### 输入

- UTF-8 文件内容：say "hi" --flag

### 预期结果

生成 CASE 保留原始文本；错误不把后续参数当子命令

## CASE-364 平台 API 请求具备默认超时且 User-Agent 与版本常量同源

- 类型：interface
- 优先级：high
- 模块：workflow
- 关联 AC：AC-2
- 需求：`.tiller/specs/modules/workflow/code-quality-refactor.md`

### 前置条件

- 配置平台仓库与测试 fetch 实现

### 步骤

1. 触发超时请求与正常请求并检查请求头与错误码

### 输入

- 阻塞响应的 fetch 实现与正常响应的 fetch 实现

### 预期结果

超时后抛出 PLATFORM_API_UNREACHABLE 且 User-Agent 使用当前版本常量

## CASE-365 各模块复用公共 git 与 errors 工具且无重复局部实现

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：AC-3
- 需求：`.tiller/specs/modules/workflow/code-quality-refactor.md`

### 前置条件

- 源码已完成公共模块抽离

### 步骤

1. 调用公共 runGit/fail 并扫描 src 源码确认无重复局部实现

### 输入

- src/*.ts 源码与公共模块导出

### 预期结果

runGit 统一设置 LC_ALL 与 GIT_TERMINAL_PROMPT=0，TillerError 保留 code/status，且无局部重复 git/fail/coded

## CASE-366 flow.ts 拆分后保持全部导出 API 兼容且单文件显著瘦身

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：AC-4
- 需求：`.tiller/specs/modules/workflow/code-quality-refactor.md`

### 前置条件

- src/flow.ts 已按职责拆分为无环子模块

### 步骤

1. 检查 dist/flow.js 导出集合与 src/flow.ts 规模

### 输入

- 编译后的 dist/flow.js 与 src/flow.ts

### 预期结果

所有既有公开函数与流程行为保持兼容且 src/flow.ts 行数显著下降

## CASE-380 resume 与 stats 消费 state.json、跳过旧目录并支持多维筛选与报错

- 类型：interface
- 优先级：high
- 模块：workflow
- 关联 AC：AC-4
- 需求：`.tiller/specs/modules/workflow/task-state-stats.md`

### 前置条件

- 工程含多个不同类型与状态的 state.json 任务及无 state.json 的历史目录

### 步骤

1. 运行 tiller resume、tiller stats 及组合过滤参数，并对旧任务编号显式执行 resume/check

### 输入

- 组合过滤参数 type/size/stage/since/until/json 及历史旧任务编号

### 预期结果

扫描跳过无 state.json 历史目录并计入 skippedLegacy；显式操作旧任务报 LEGACY_TASK_UNSUPPORTED；stats 准确输出分布与 stageHealth

## CASE-386 check 严格只读且向后兼容历史 state.json 并满足记录安全

- 类型：interface
- 优先级：high
- 模块：workflow
- 关联 AC：AC-3
- 需求：`.tiller/specs/modules/workflow/ai-efficiency-metrics.md`

### 前置条件

- 存在历史 version 2 state.json 及含 timing/effort 的新任务

### 步骤

1. 对历史任务与当前任务执行解析与只读 check

### 输入

- 缺失新字段的 state.json 与完整新任务目录

### 预期结果

check 不改写 task.md、state.json、工作区或本机流水；无 timing/effort/durationMs 的历史 version 2 state.json 正常读取；输出满足 recordSafety 无本机绝对路径或敏感信息

## CASE-387 tiller stats 汇总耗时、人工基线、节省工时与执行加速比

- 类型：interface
- 优先级：high
- 模块：workflow
- 关联 AC：AC-4
- 需求：`.tiller/specs/modules/workflow/ai-efficiency-metrics.md`

### 前置条件

- 工程同时存在含 timing/effort（含 manual 与 formula）及历史无该字段的任务

### 步骤

1. 运行 tiller stats --json 检查总览与单任务摘要

### 输入

- 混合历史任务、formula 任务与 manual 覆盖任务的工程

### 预期结果

stats 正确输出 timing、effort 与 efficiency 聚合指标，区分 manual 与 formula 数量，历史缺失任务不污染均值

## CASE-388 check 与 inspectFlow 回显 timing 与 effort 且保持只读与历史兼容

- 类型：interface
- 优先级：high
- 模块：workflow
- 关联 AC：AC-1
- 需求：`.tiller/specs/modules/workflow/acceptance-effort-prompt.md`

### 前置条件

- 存在含 timing/effort 的新任务及无该字段的历史 version 2 任务

### 步骤

1. 对新任务与历史任务执行 tiller check 并核对返回字段与文件未变动

### 输入

- 新任务与历史任务的 state.json

### 预期结果

check 输出包含 state.json 已有的 timing 与 effort，历史缺失字段时省略，且不修改 task.md、state.json、工作区或本机流水

## CASE-389 交付规则与入口指引明确验收顺带汇报 timing 与 effort 且不超字符预算

- 类型：interface
- 优先级：high
- 模块：workflow
- 关联 AC：AC-2
- 需求：`.tiller/specs/modules/workflow/acceptance-effort-prompt.md`

### 前置条件

- 工程包含分发 resources 与受管镜像文件

### 步骤

1. 校验 delivery.md、entry.md、镜像内容、project.json 受管摘要与必读字符总预算

### 输入

- 仓库受管资源与 project.json

### 预期结果

delivery.md、entry.md、镜像文件与 project.json 摘要一致，明确验收汇报附 timing/effort 与可选 --estimate/--complexity 覆盖，必读受管文档不超过 8000 字符

## CASE-390 代码任务需求规格同步强门禁与显式豁免

- 类型：interface
- 优先级：high
- 模块：workflow
- 关联 AC：AC-1
- 需求：`.tiller/specs/modules/workflow/spec-sync-gate.md`

### 前置条件

- 已初始化 Git 工程并执行 start

### 步骤

1. 对无 specs 引用与无豁免的代码任务执行 confirm requirements、check 与 accept
2. 对非代码与 validation 任务及带 --no-spec-change --spec-reason 的代码任务执行确认

### 输入

- feature/bugfix/improvement/migration 任务与 documentation/validation 任务

### 预期结果

未挂载且未豁免的代码任务以 SPEC_SYNC_REQUIRED 阻断，start 仅提示不阻断；显式豁免、补挂 specs 以及非代码/validation 任务放行

## CASE-391 模块专题规格须在模块主 requirements.md 挂链

- 类型：interface
- 优先级：high
- 模块：workflow
- 关联 AC：AC-2
- 需求：`.tiller/specs/modules/workflow/spec-sync-gate.md`

### 前置条件

- 存在模块专题规格文件 .tiller/specs/modules/<模块>/<专题>.md

### 步骤

1. 在模块主 requirements.md 缺失或未引用该专题时执行 confirm requirements、check 与 accept
2. 在主 requirements.md 补挂专题链接后重新确认

### 输入

- 引用模块专题规格的代码任务

### 预期结果

缺主文件或未挂链以 SPEC_TOPIC_UNLINKED 阻断并指出主文件路径，补链后通过

## CASE-392 standard 代码任务模块主 design.md 同步强门禁与豁免失效

- 类型：interface
- 优先级：high
- 模块：workflow
- 关联 AC：AC-3
- 需求：`.tiller/specs/modules/workflow/spec-sync-gate.md`

### 前置条件

- standard 代码任务已完成需求确认与任务设计填写

### 步骤

1. 在模块主 design.md 缺失、空壳或未相对基线更新时执行 confirm design、check 与 accept
2. 分别验证同步更新 design.md、显式 --no-design-sync --design-reason 豁免及修改豁免理由后确认失效

### 输入

- standard 代码任务与模块 design.md 变更或设计豁免参数

### 预期结果

未同步且未豁免以 DESIGN_SYNC_REQUIRED 阻断；同步更新或显式豁免后通过，修改豁免声明使原确认失效

## CASE-394 受管规则前置告知、专题挂链约定、必读预算与 0.5.0 契约

- 类型：interface
- 优先级：medium
- 模块：workflow
- 关联 AC：AC-5
- 需求：`.tiller/specs/modules/workflow/spec-sync-gate.md`

### 前置条件

- 已同步 resources/、.tiller/、AGENTS.md 与 CLI help

### 步骤

1. 检查受管入口、usage、core、requirements/design 规则与 CLI 帮助文案及必读字符总数

### 输入

- resources/entry.md、resources/usage.md、resources/rules/、tiller --help

### 预期结果

规则明确要求确认前主动披露拟更新 specs/design/cases 清单及专题挂链约定，必读总字符不超过 8000，版本保持 0.5.0
