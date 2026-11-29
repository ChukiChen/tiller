# workflow / behavior

## CASE-002 标准开发任务在需求确认后仍需设计确认

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/requirements.md#flow-03-选择必要工作与验证安排`, `.tiller/specs/modules/workflow/requirements.md#flow-15-在关键节点取得人工确认`

### 前置条件

- 对应模块 workflow 的规格与运行环境可用。

### 步骤

1. 执行测试文件 `test/flow-cli.test.mjs` 中引用本用例的具名测试。
2. 核对实际结果与预期结果一致，且没有失败、跳过或伪造记录。

### 输入

- 按“标准开发任务在需求确认后仍需设计确认”的场景准备正常输入和必要的边界输入。

### 预期结果

测试通过，并且标准开发任务在需求确认后仍需设计确认。

## CASE-003 需求和范围变化会使命中旧确认失效

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/requirements.md#flow-02-明确要求与交付边界`, `.tiller/specs/modules/workflow/requirements.md#flow-15-在关键节点取得人工确认`

### 前置条件

- 对应模块 workflow 的规格与运行环境可用。

### 步骤

1. 执行测试文件 `test/flow-cli.test.mjs` 中引用本用例的具名测试。
2. 核对实际结果与预期结果一致，且没有失败、跳过或伪造记录。

### 输入

- 按“需求和范围变化会使命中旧确认失效”的场景准备正常输入和必要的边界输入。

### 预期结果

测试通过，并且需求和范围变化会使命中旧确认失效。

## CASE-010 未通过技术自检的任务不能记录交付验收

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/requirements.md#flow-09-依据验证结果判断交付`, `.tiller/specs/modules/workflow/requirements.md#flow-15-在关键节点取得人工确认`

### 前置条件

- 对应模块 workflow 的规格与运行环境可用。

### 步骤

1. 执行测试文件 `test/flow-cli.test.mjs` 中引用本用例的具名测试。
2. 核对实际结果与预期结果一致，且没有失败、跳过或伪造记录。

### 输入

- 按“未通过技术自检的任务不能记录交付验收”的场景准备正常输入和必要的边界输入。

### 预期结果

测试通过，并且未通过技术自检的任务不能记录交付验收。

## CASE-013 需求确认绑定已写明的需求正文，正文变化后确认失效

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/rules/core.md#人工确认`, `.tiller/rules/core.md#任务记录约定`

### 前置条件

- 对应模块 workflow 的规格与运行环境可用。

### 步骤

1. 执行测试文件 `test/flow-cli.test.mjs` 中引用本用例的具名测试。
2. 核对实际结果与预期结果一致，且没有失败、跳过或伪造记录。

### 输入

- 按“需求确认绑定已写明的需求正文，正文变化后确认失效”的场景准备正常输入和必要的边界输入。

### 预期结果

测试通过，并且需求确认绑定已写明的需求正文，正文变化后确认失效。

## CASE-014 用户原话不能替代缺失的需求正文

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/rules/core.md#人工确认`, `.tiller/rules/activities/requirements.md#确认`

### 前置条件

- 对应模块 workflow 的规格与运行环境可用。

### 步骤

1. 执行测试文件 `test/flow-cli.test.mjs` 中引用本用例的具名测试。
2. 核对实际结果与预期结果一致，且没有失败、跳过或伪造记录。

### 输入

- 按“用户原话不能替代缺失的需求正文”的场景准备正常输入和必要的边界输入。

### 预期结果

测试通过，并且用户原话不能替代缺失的需求正文。

## CASE-052 规划依赖阻塞、未覆盖需求提示与正文失效

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261022-first-batch#AC-2
- 需求：`.tiller/specs/modules/workflow/requirements.md#3-规划拆分`

### 前置条件

- 对应模块 workflow 的规格与运行环境可用。

### 步骤

1. 执行测试文件 `test/first-batch.test.mjs` 中引用本用例的具名测试。
2. 核对实际结果与预期结果一致，且没有失败、跳过或伪造记录。

### 输入

- 按“规划依赖阻塞、未覆盖需求提示与正文失效”的场景准备正常输入和必要的边界输入。

### 预期结果

测试通过，并且规划依赖阻塞、未覆盖需求提示与正文失效。

## CASE-056 任务阶段由记录事实推导并在失效时回退

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261022-round8#AC-2
- 需求：`.tiller/specs/modules/workflow/requirements.md#flow-25-从事实推导任务阶段`, `.tiller/specs/modules/workflow/requirements.md#flow-09-依据验证结果判断交付`

### 前置条件

- 对应模块 workflow 的规格与运行环境可用。

### 步骤

1. 执行测试文件 `test/first-batch.test.mjs` 中引用本用例的具名测试。
2. 核对实际结果与预期结果一致，且没有失败、跳过或伪造记录。

### 输入

- 按“任务阶段由记录事实推导并在失效时回退”的场景准备正常输入和必要的边界输入。

### 预期结果

测试通过，并且任务阶段由记录事实推导并在失效时回退。

## CASE-057 已验收任务关闭只清本机并可重新打开

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261022-round8#AC-3
- 需求：`.tiller/specs/modules/workflow/requirements.md#flow-26-关闭放弃与恢复`, `.tiller/specs/modules/workflow/requirements.md#flow-15-在关键节点取得人工确认`

### 前置条件

- 对应模块 workflow 的规格与运行环境可用。

### 步骤

1. 执行测试文件 `test/first-batch.test.mjs` 中引用本用例的具名测试。
2. 核对共享 task.md 内容与修改时间不变、本机任务目录已删除，随后 reopen 回到已验证。

### 输入

- 按“已验收任务关闭只清本机并可重新打开”的场景准备正常输入和必要的边界输入。

### 预期结果

测试通过，并且已验收任务 close 只删除本机任务目录、不 materialize 未跟踪 task 到 primary；合入快进后的跟踪记录仍可 reopen 继续交付。

## CASE-058 放弃任务清本机后不再出现在规划与恢复中

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：AC-2
- 需求：`.tiller/specs/modules/workflow/surefire-abandon.md`

### 前置条件

- 对应模块 workflow 的规格与运行环境可用。

### 步骤

1. 在任务 worktree 中执行 `close --abandon`。
2. 核对共享任务记录、最新提交、规划状态与 resume。

### 输入

- 已确认但未验收的任务与本机 worktree。

### 预期结果

abandon 不写共享 task.md、不产生放弃提交；规划不再把该任务算作进行中或已验收，resume 不列出该任务，后续恢复命令因记录不存在失败。

## CASE-060 无原话确认自动记录确认人

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261022-round9#AC-1
- 需求：`.tiller/specs/modules/workflow/requirements.md#flow-15-在关键节点取得人工确认`

### 前置条件

- 对应模块 workflow 的规格与运行环境可用。

### 步骤

1. 执行测试文件 `test/flow-cli.test.mjs` 中引用本用例的具名测试。
2. 核对实际结果与预期结果一致，且没有失败、跳过或伪造记录。

### 输入

- 按“无原话确认自动记录确认人”的场景准备正常输入和必要的边界输入。

### 预期结果

测试通过，并且无原话确认自动记录确认人。

## CASE-062 结构化任务模板在确认前校验必填段落

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261022-round9#AC-2
- 需求：`.tiller/specs/modules/workflow/requirements.md#2-开始与接续`

### 前置条件

- 对应模块 workflow 的规格与运行环境可用。

### 步骤

1. 执行测试文件 `test/flow-cli.test.mjs` 中引用本用例的具名测试。
2. 核对实际结果与预期结果一致，且没有失败、跳过或伪造记录。

### 输入

- 按“结构化任务模板在确认前校验必填段落”的场景准备正常输入和必要的边界输入。

### 预期结果

测试通过，并且结构化任务模板在确认前校验必填段落。

## CASE-063 需求与设计确认使用独立摘要

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261022-round9#AC-3
- 需求：`.tiller/specs/modules/workflow/requirements.md#flow-06-处理要求和方案变化`

### 前置条件

- 对应模块 workflow 的规格与运行环境可用。

### 步骤

1. 执行测试文件 `test/flow-cli.test.mjs` 中引用本用例的具名测试。
2. 核对实际结果与预期结果一致，且没有失败、跳过或伪造记录。

### 输入

- 按“需求与设计确认使用独立摘要”的场景准备正常输入和必要的边界输入。

### 预期结果

测试通过，并且需求与设计确认使用独立摘要。

## CASE-064 历史任务正文与验收条件保持可读

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261022-round9#AC-4
- 需求：`.tiller/specs/modules/workflow/requirements.md#4-任务记录`

### 前置条件

- 对应模块 workflow 的规格与运行环境可用。

### 步骤

1. 执行测试文件 `test/flow-cli.test.mjs` 中引用本用例的具名测试。
2. 核对实际结果与预期结果一致，且没有失败、跳过或伪造记录。

### 输入

- 无结构化格式标记的历史任务正文与顶层验收条件。

### 预期结果

历史任务正文与验收条件可读取，任务按当前记录事实推导阶段。

## CASE-066 验收确认可省略原话并记录验收人

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261022-round9#AC-1
- 需求：`.tiller/specs/modules/workflow/requirements.md#flow-15-在关键节点取得人工确认`

### 前置条件

- 对应模块 workflow 的规格与运行环境可用。

### 步骤

1. 执行测试文件 `test/flow-cli.test.mjs` 中引用本用例的具名测试。
2. 核对实际结果与预期结果一致，且没有失败、跳过或伪造记录。

### 输入

- 按“验收确认可省略原话并记录验收人”的场景准备正常输入和必要的边界输入。

### 预期结果

测试通过，并且验收确认可省略原话并记录验收人。

## CASE-067 设计确认要求方案与影响非空

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261022-round9#AC-2
- 需求：`.tiller/specs/modules/workflow/requirements.md#flow-27-结构化正文与去原话确认`

### 前置条件

- 对应模块 workflow 的规格与运行环境可用。

### 步骤

1. 执行测试文件 `test/flow-cli.test.mjs` 中引用本用例的具名测试。
2. 核对实际结果与预期结果一致，且没有失败、跳过或伪造记录。

### 输入

- 按“设计确认要求方案与影响非空”的场景准备正常输入和必要的边界输入。

### 预期结果

测试通过，并且设计确认要求方案与影响非空。

## CASE-077 PR 验证结果按验收条件只列当前有效记录

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261022-round12#AC-3
- 需求：`.tiller/specs/modules/workflow/requirements.md#5-提交与-prmr-草稿`

### 前置条件

- 对应模块 workflow 的规格与运行环境可用。

### 步骤

1. 执行测试文件 `test/pr.test.mjs` 中引用本用例的具名测试。
2. 核对实际结果与预期结果一致，且没有失败、跳过或伪造记录。

### 输入

- 按“PR 验证结果按验收条件只列当前有效记录”的场景准备正常输入和必要的边界输入。

### 预期结果

测试通过，并且 PR 验证结果按验收条件只列当前有效记录，历史失败或旧命令不混入。

## CASE-081 PR 标题摘要按显式、元数据、提交、任务标题回退

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261022-round13#AC-1
- 需求：`.tiller/specs/modules/workflow/requirements.md#5-提交与-prmr-草稿`

### 前置条件

- 对应模块 workflow 的规格与运行环境可用。

### 步骤

1. 执行测试文件 `test/pr.test.mjs` 中引用本用例的具名测试。
2. 核对实际结果与预期结果一致，且没有失败、跳过或伪造记录。

### 输入

- 按“PR 标题摘要按显式、元数据、提交、任务标题回退”的场景准备正常输入和必要的边界输入。

### 预期结果

测试通过，并且PR 标题摘要按显式、元数据、提交、任务标题回退。

## CASE-082 PR 变更内容按提交时间正序

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261022-round13#AC-2
- 需求：`.tiller/specs/modules/workflow/requirements.md#5-提交与-prmr-草稿`

### 前置条件

- 对应模块 workflow 的规格与运行环境可用。

### 步骤

1. 执行测试文件 `test/pr.test.mjs` 中引用本用例的具名测试。
2. 核对实际结果与预期结果一致，且没有失败、跳过或伪造记录。

### 输入

- 按“PR 变更内容按提交时间正序”的场景准备正常输入和必要的边界输入。

### 预期结果

测试通过，并且PR 变更内容按提交时间正序。

## CASE-088 按 node:test 输出核实具名测试与文件结果

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261022-round14#AC-3
- 需求：`.tiller/specs/modules/verification/requirements.md#3-用例先行`

### 前置条件

- 对应模块 workflow 的规格与运行环境可用。

### 步骤

1. 执行测试文件 `test/verification-integrity.test.mjs` 中引用本用例的具名测试。
2. 核对实际结果与预期结果一致，且没有失败、跳过或伪造记录。

### 输入

- 按“按 node:test 输出核实具名测试与文件结果”的场景准备正常输入和必要的边界输入。

### 预期结果

测试通过，并且按 node:test 输出核实具名测试与文件结果。

## CASE-094 失败先行复用私有报告适配器

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261022-round15#AC-3
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 对应模块 workflow 的规格与运行环境可用。

### 步骤

1. 执行测试文件 `test/verification-integrity.test.mjs` 中引用本用例的具名测试。
2. 核对实际结果与预期结果一致，且没有失败、跳过或伪造记录。

### 输入

- 按“失败先行复用私有报告适配器”的场景准备正常输入和必要的边界输入。

### 预期结果

测试通过，并且失败先行复用私有报告适配器。

## CASE-096 验证摘要与详细日志

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261022-round15#AC-5
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 对应模块 workflow 的规格与运行环境可用。

### 步骤

1. 执行测试文件 `test/verification-integrity.test.mjs` 中引用本用例的具名测试。
2. 核对实际结果与预期结果一致，且没有失败、跳过或伪造记录。

### 输入

- 按“验证摘要与详细日志”的场景准备正常输入和必要的边界输入。

### 预期结果

测试通过，并且验证摘要与详细日志。

## CASE-098 用例先于测试登记完整测试设计

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：20261022-round16#AC-1
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 已确认任务的 AC-1 与 workflow 模块规范存在。

### 步骤

1. 在该任务尚未创建任何测试文件时执行 case add。
2. 读取生成的 Markdown 用例并核对设计字段。

### 输入

- 任务 20261022-round16、workflow/behavior、标题、AC-1、预期结果与源码路径。

### 预期结果

用例获得稳定 CASE 编号，Markdown 含前置条件、步骤、输入、预期结果、类型、优先级和关联 AC；命令不要求测试引用，返回待实现状态与测试骨架。

## CASE-102 check 分阶段要求用例与引用测试

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：20261022-round16#AC-5
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 一个任务的需求与设计确认有效，验收条件带编号。

### 步骤

1. 设计确认后先运行 check，再登记缺字段或用例未实现的用例。
2. 验证后运行 check，核对引用测试、当前核实和新鲜度要求。

### 输入

- 无用例、缺少预期结果、无测试引用、验证缺失或过期等阶段输入。

### 预期结果

设计阶段要求每个 AC 有具备预期结果等关键字段的用例；验证或验收阶段要求每个用例至少一个引用测试，且相关验证当前通过、已核实、未过期。

## CASE-104 评审发现持久化并阻塞验收

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261022-round17#AC-1
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 任务已进入验收前阶段，评审人可运行 review。

### 步骤

1. 记录阻塞发现，执行 accept；清除发现后再次验收。

### 输入

- 带阻塞发现与已解决发现的 task.md。

### 预期结果

发现写入 task.md；未解决阻塞存在时 accept 失败，清除后可验收。

## CASE-110 历史 work 记录迁入结构化 task

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261023-migrate-work#AC-1
- 需求：`.tiller/specs/modules/workflow/requirements.md#4-任务记录`

### 前置条件

- 仓库基于 aed8a9b，迁移前存在 .tiller/work 历史目录

### 步骤

1. 读取迁移映射与每个 .tiller/task/<id>/task.md
2. 核对原 work.md 标题、历史正文与附属文件引用

### 输入

- 迁移前 17 个 work 目录的标识清单

### 预期结果

17 个同 id task.md 均存在，保留原历史内容且不伪造确认、验证或验收

## CASE-111 现行文档与初始化只使用 task 目录

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261023-migrate-work#AC-2
- 需求：`.tiller/specs/modules/workflow/requirements.md#4-任务记录`, `.tiller/specs/modules/standards/requirements.md#2-必读与按需读取`

### 前置条件

- 空工程可由 initialize 建立骨架

### 步骤

1. 检查 README、usage、rules、context、specs、index 与 generated skeleton

### 输入

- 当前仓库和全新初始化工程

### 预期结果

文档不再把 work 表述为现行模型，初始化不创建 work 目录或列出 work 分类

## CASE-158 回填任务记录保留测试名到 CASE 的映射表

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261023-case-backfill#AC-4
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 任务 20261023-case-backfill 已实现回填

### 步骤

1. 读取 .tiller/task/20261023-case-backfill/task.md 映射节

### 输入

- 映射表正文

### 预期结果

task.md 含「映射」节，列出文件::旧测试名到 CASE 的复用或新建及理由

## CASE-163 近期已验收任务完成关闭且不伪造遗留验收

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：20261023-hygiene-p1p2#AC-1
- 需求：`.tiller/specs/modules/workflow/requirements.md#6-任务阶段与结束`

### 前置条件

- 近期任务已验收且未关闭

### 步骤

1. 执行 close 后读取 resume 的任务阶段

### 输入

- first-batch、round8/9/11-17、migrate-work、case-backfill、specs-pure-req

### 预期结果

上述任务均为已关闭，迁移遗留任务未被伪造为已验收

## CASE-166 本地陈旧分支清理保留主分支且不触碰远端

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261023-hygiene-p1p2#AC-4
- 需求：`.tiller/specs/modules/workflow/requirements.md#5-提交与-prmr-草稿`

### 前置条件

- 本地存在已合入的 codex、backup 与旧 round 分支

### 步骤

1. 删除点名的本地陈旧分支后列出 refs/heads

### 输入

- 当前仓库本地分支列表

### 预期结果

陈旧分支不再存在，main 与当前任务分支保留，远端分支未被删除

## CASE-174 缺少日期前缀的任务编号得到明确警告

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：20261023-flow-hardening-wave1#AC-1
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 工程已初始化且任务编号合法但无日期前缀

### 步骤

1. 以无日期前缀编号执行 start

### 输入

- 任务编号 legacy-task

### 预期结果

start 返回 YYYYMMDD- 前缀警告，保留原任务编号不改写，公开示例均带日期前缀

## CASE-175 设计确认前验证与确认后未提交业务改动可见

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：20261023-flow-hardening-wave1#AC-2
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- standard 任务需求和设计均可确认，Git 工作区可用

### 步骤

1. 设计确认前执行 verify，并在确认提交后修改业务文件

### 输入

- 验证早于设计确认；src 文件未提交

### 预期结果

verify 仍可执行；check 汇总过程卫生 issue 并阻断默认 accept

## CASE-178 日期前缀过程卫生与运行器引导共享回归入口

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261023-flow-hardening-wave1#AC-5
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 实现已完成且构建产物可用

### 步骤

1. 运行新增具名测试与全量 npm 验证脚本

### 输入

- 全量构建、lint、类型检查、测试和包冒烟

### 预期结果

新增行为均有具名测试并通过全量验证

## CASE-179 标准任务设计的空白或占位字段产生可定位提示

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261023-flow-hardening-wave2#AC-1
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 存在已确认的 standard 任务

### 步骤

1. 将设计字段改为空白或占位后运行 check

### 输入

- 空白设计与 TODO 占位设计

### 预期结果

check 对空白或占位的方案、取舍、影响与风险逐字段给出指向 task.md 的 warning，且不单独阻断

## CASE-180 decisions 与模块设计空壳在 check 中可定位预警

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261023-flow-hardening-wave2#AC-1
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 工程包含 specs/decisions.md 和本任务涉及模块

### 步骤

1. 写入空壳 decisions 与模块 design 后运行 check

### 输入

- 仅标题和引导文字的两类规格文件

### 预期结果

decisions.md 无有效决定条目、任务涉及模块的 design.md 仅有标题时，check 分别给出带路径的 warning

## CASE-185 流程硬化第二波用例与版本保持一致

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261023-flow-hardening-wave2#AC-4
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 第二波实现和测试已完成

### 步骤

1. 扫描测试引用与版本字段

### 输入

- 测试目录、package.json 和 project.json

### 预期结果

CASE-179 至 CASE-185 均有具名测试引用，包与资源版本保持 0.5.0

## CASE-187 同一 AC 或 CASE 连续失败后停止自动重试

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：20261024-gap-closure#AC-2
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 任务有两条可失败验证或一个关联用例

### 步骤

1. 连续执行两次失败验证
2. 运行 check 并读取停止提示
3. 执行一次成功验证后再运行 check

### 输入

- 失败与成功的验证记录

### 预期结果

同一 AC 或 CASE 连续两次失败且无成功核实后，verify 与 check 给出 FLOW-05 停止提示；成功核实清零

## CASE-190 新任务标记省略开工前摘要并写入当前任务本机旁路

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261024-doc-templates#AC-1
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 对应模块与运行环境可用。

### 步骤

1. 执行覆盖本用例的测试。
2. 核对实际结果与预期结果一致。

### 输入

- 按用例描述准备正常输入及必要的边界输入。

### 预期结果

新 task.md 的 tiller-task 标记不含 preExisting，开工前脏文件摘要保存在 .tiller/local/<id>/pre-existing.json

## CASE-193 需求确认拒绝关键章节空白或占位

- 类型：behavior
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

confirm requirements 对空白或占位关键章节返回可定位缺失，旧任务仅有范围章节仍可确认

## CASE-194 设计模板与确认校验覆盖失败处理验证入口

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261024-doc-templates#AC-3
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 对应模块与运行环境可用。

### 步骤

1. 执行覆盖本用例的测试。
2. 核对实际结果与预期结果一致。

### 输入

- 按用例描述准备正常输入及必要的边界输入。

### 预期结果

standard 设计模板包含方案、失败处理、取舍、影响与风险、验证入口，空白或占位关键节在 confirm design 与 check 中可定位

## CASE-196 project 模式 start 创建任务本机 worktree

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261024-task-worktrees#AC-1
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 临时 Git 工程已有提交

### 步骤

1. 在 project 工程执行 start
2. 读取结果并用 Git 核对路径和当前分支

### 输入

- 带 type 与可选 slug 的任务

### 预期结果

start 在 .tiller/local/<id>/worktrees/ 创建分支为类型/任务编号[-描述]的 Git worktree，并在结果中返回路径

## CASE-198 close 与 abandon 强拆 worktree 并清理本任务日志

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261024-task-worktrees#AC-3
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 两个任务各有 worktree 与日志，另有未关闭任务日志

### 步骤

1. 关闭已验收任务并放弃另一任务
2. 核对 worktree 与本任务日志消失，旁观任务日志仍在

### 输入

- 含未提交改动的 worktree

### 预期结果

close 与 close --abandon 删除该任务全部 worktree 和 .tiller/local/<id>/logs/，其他任务日志保持

## CASE-199 旧任务无 worktree 时 close 与 abandon 仍清理日志

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261024-task-worktrees#AC-4
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 任务记录存在但 worktree 与本机清单均不存在

### 步骤

1. 为旧任务准备日志目录
2. 分别执行 close 与 close --abandon

### 输入

- 缺少 worktree 的任务

### 预期结果

worktree 缺失按幂等跳过，close/abandon 成功并删除既有日志目录

## CASE-200 start 建树失败不留半套

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261024-task-worktrees#AC-1, 20261024-task-worktrees#AC-2
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- project 目标路径已存在；workspace 一个业务仓不是 Git 仓库；另有环境无法执行 Git

### 步骤

1. 分别在冲突路径、失效业务仓与无 Git 环境执行 start
2. 核对错误码、task.md 与 management 路径

### 输入

- 冲突路径、失效业务仓与缺失 Git

### 预期结果

目标路径已占用、workspace 业务仓非 Git 或 Git 不可用时 start 失败，不写 task.md，也不遗留已建 worktree

## CASE-206 已验收 close 保持共享自检且 check 仍报告提示

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261024-taskmd-cleanup#AC-2
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 已验收任务触发模块回归与规格回写提示

### 步骤

1. 执行 close 前后读取 task.md 全文与 ## 自检
2. 执行 check 并读取 warnings

### 输入

- 已验收且 specs 未回写的任务

### 预期结果

close 前后 task.md 内容完全一致且不新增 ## 关闭；check 的 warnings 仍包含回归与回写提示。

## CASE-210 workspace 任务本机目录保留 management 与登记路径

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：20261026-local-task-layout#AC-2
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- workspace 已登记多个业务仓

### 步骤

1. start 一个 workspace 任务

### 输入

- 任务编号为 20261026-layout-workspace

### 预期结果

management 和各 repository.path 均位于 .tiller/local/<id>/worktrees 下并使用同一任务分支

## CASE-211 close 与 abandon 删除新布局整个任务目录

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：20261026-local-task-layout#AC-3
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 新布局任务已创建 worktree、日志和旁路

### 步骤

1. 分别执行 close 与 close --abandon

### 输入

- 已验收任务和未验收任务各一个

### 预期结果

任务 worktree 被拆除，整棵 .tiller/local/<id> 删除，其他任务目录保留

## CASE-216 pr 阻断本任务未提交记录

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：20261026-pr-task-sync#AC-1
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 任务已确认且工作树可读取

### 步骤

1. 修改本任务 task.md 或范围内 cases/specs 后运行 pr

### 输入

- 本任务记录相对 HEAD 有未提交改动

### 预期结果

pr 以 PR_TASK_RECORDS_DIRTY 失败并列出记录路径

## CASE-217 pr 在任务记录已提交后生成草稿

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：20261026-pr-task-sync#AC-1
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 本任务记录与范围内 cases/specs 已提交

### 步骤

1. 运行 pr 并读取五段草稿

### 输入

- 干净工作树

### 预期结果

pr 成功生成既有五段 PR/MR 草稿

## CASE-218 其他任务脏记录不阻断本任务 pr

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261026-pr-task-sync#AC-1
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 本任务记录干净，另一任务 task.md 有未提交改动

### 步骤

1. 运行本任务 pr

### 输入

- 仅其他任务 .tiller/task/<other>/ 变脏

### 预期结果

本任务 pr 成功且不把其他任务路径列为阻断项

## CASE-219 无 Git 工作树时 pr 跳过记录门禁并提示

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261026-pr-task-sync#AC-1
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 任务记录存在但 Git 工作树不可读取

### 步骤

1. 运行 pr 并读取 warnings

### 输入

- 移除 Git 元数据后的任务工作树

### 预期结果

pr 不因记录门禁失败，并在 warnings 说明无法读取未提交改动

## CASE-221 已关闭任务收尾记录随本分支提交

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261026-pr-task-sync#AC-3
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 本任务分支包含该关闭任务的 task.md 清理提交

### 步骤

1. 读取已关闭任务 task.md
2. 断言含验收与关闭事实

### 输入

- 按用例描述准备正常输入及必要的边界输入。

### 预期结果

仓库中 .tiller/task/20261026-local-task-layout/task.md 含验收与关闭记录，且相对 HEAD 已提交

## CASE-223 未验收任务 pr 被阻断

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261026-post-merge-freeze#AC-1
- 需求：`.tiller/specs/modules/workflow/requirements.md#flow-35-prmr-前同步任务记录`

### 前置条件

- 任务已验证但尚无有效交付验收

### 步骤

1. 运行 pr

### 输入

- 任务记录干净或存在未提交改动

### 预期结果

pr 以 PR_NOT_ACCEPTED 失败并提示先 accept、提交任务记录再 pr

## CASE-224 已验收 close 只清本机不改共享记录

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261026-post-merge-freeze#AC-2
- 需求：`.tiller/specs/modules/workflow/requirements.md#flow-26-关闭放弃与恢复`

### 前置条件

- 任务已有有效交付验收

### 步骤

1. 记录 task.md 内容与哈希后运行 close

### 输入

- 已验收任务及本机 .tiller/local/<id>/ 数据

### 预期结果

close 删除本机任务目录和工作树，task.md 内容与哈希不变，重新 check 仍通过

## CASE-226 PR 同步任务遗留记录按冻结约定收敛

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261026-post-merge-freeze#AC-4
- 需求：`.tiller/specs/modules/workflow/requirements.md#flow-35-prmr-前同步任务记录`

### 前置条件

- 20261026-pr-task-sync 主仓记录含合入后写入的验收与关闭段

### 步骤

1. 读取该任务 task.md 并与合入提交内容核对

### 输入

- 任务分支工作区

### 预期结果

共享记录恢复为合入内容，不含合入后追加的验收与关闭段，工作区无该文件脏改动

## CASE-235 GitHub merge 成功后自动清理本机任务

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：20261026-readme-merge-close#AC-2
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 已验收任务拥有本机 worktree，project.platform 为 github，mock REST API 合入成功

### 步骤

1. 运行 tiller merge <task-id>

### 输入

- 已验收任务编号与模拟成功的 GitHub REST API

### 预期结果

调用 GitHub REST API 以 squash 合入 <任务分支>，成功后 close 该任务并删除 .tiller/local/<task-id>

## CASE-236 GitHub merge 失败时保留下本机任务

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：20261026-readme-merge-close#AC-2
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 已验收任务拥有本机 worktree，project.platform 为 github，mock REST API 合入失败

### 步骤

1. 运行 tiller merge <task-id>

### 输入

- 已验收任务编号与模拟失败的 GitHub REST API

### 预期结果

命令非零退出并报告合入失败，不调用 close，任务 local 与 worktree 仍在

## CASE-237 GitLab merge 成功后自动清理本机任务

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：20261026-readme-merge-close#AC-3
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 已验收任务拥有本机 worktree，project.platform 为 gitlab，mock REST API 合入成功

### 步骤

1. 运行 tiller merge <task-id>

### 输入

- 已验收任务编号与模拟成功的 GitLab REST API

### 预期结果

调用 GitLab REST API 以 squash 合入 <任务分支>，成功后 close 该任务并删除 .tiller/local/<task-id>

## CASE-238 GitLab merge 失败时保留下本机任务

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：20261026-readme-merge-close#AC-3
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 已验收任务拥有本机 worktree，project.platform 为 gitlab，mock REST API 合入失败

### 步骤

1. 运行 tiller merge <task-id>

### 输入

- 已验收任务编号与模拟失败的 GitLab REST API

### 预期结果

命令非零退出并报告合入失败，不调用 close，任务 local 与 worktree 仍在

## CASE-247 init 无平台 CLI 时经 GitHub API 推送并创建 PR

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：20261026-api-remote-ops#AC-2, 20261026-api-remote-ops#AC-1
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- Git 工程有 HEAD、origin 指向 GitHub、PATH 无平台 CLI

### 步骤

1. 以 mock fetch 运行 init --platform github
2. 检查 mock HTTP 请求、initBaseline 与 PR URL

### 输入

- 设置测试用 GITHUB_TOKEN 与 GitHub origin

### 预期结果

仅设置 GITHUB_TOKEN 且 PATH 无 github/gh 时，init 通过 mock HTTP 调用 Git Data API 推送 chore/tiller-init，并调用 pulls API 创建初始化 PR

## CASE-248 init 缺 token 时预检失败并给出 API token 中文下一步

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：AC-1
- 需求：`.tiller/specs/modules/initialization/requirements.md#6-验收条件`

### 前置条件

- Git 工程有 HEAD、origin 可解析、环境没有平台 token

### 步骤

1. 运行 init
2. 检查退出码、错误指引、`.tiller/local`、初始化分支与提交

### 输入

- 无平台 token 的 GitHub 与 GitLab 工程

### 预期结果

缺少 GITHUB_TOKEN/GH_TOKEN 或 GITLAB_TOKEN/GL_TOKEN 时 init 在写盘前非零退出，提示设置 token 与 API 地址，不创建本机目录、初始化分支或提交

## CASE-249 merge 经平台 API squash 合入成功后自动 close

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：20261026-api-remote-ops#AC-3, 20261026-api-remote-ops#AC-1
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 已验收任务、对应 token、origin 可解析且 mock API 返回合入成功

### 步骤

1. 运行 tiller merge <task-id>
2. 检查 squash 请求、返回 command 与 local 清理

### 输入

- GitHub 与 GitLab 的 mock HTTP 成功响应

### 预期结果

已验收任务的 GitHub PR 或 GitLab MR 由 REST API squash 合入，成功后自动 close 并清理任务 local

## CASE-250 merge API 失败时保留 local 和 worktree

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：20261026-api-remote-ops#AC-3
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 已验收任务、对应 token、mock API 返回合入失败

### 步骤

1. 运行 tiller merge <task-id>
2. 检查错误码、工作树和 local 目录

### 输入

- GitHub 与 GitLab 的 mock HTTP 失败响应

### 预期结果

平台 API 非 2xx 或返回不可合入时 tiller merge 非零退出，报告截断后的平台错误且不 close、不删除本机任务

## CASE-255 merge 后默认删除 feat 本地与远端分支

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261026-flow-stability#AC-2
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 已验收任务的 feat 分支存在本地与远端。

### 步骤

1. 运行 merge 合入并自动收尾。

### 输入

- 平台合入成功且未使用 --keep-branch。

### 预期结果

本机 worktree 与 feat 本地、远端分支均被删除。

## CASE-260 check 对业务范围做中的交付路径给出 warning

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261026-flow-stability#AC-4
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 任务已在业务范围“做”中写入交付文件路径。

### 步骤

1. 运行 check。

### 输入

- 路径位于 src/test/resources/.tiller 或以代码文档扩展名出现。

### 预期结果

check 返回可定位 warning 且不因此升级为阻塞项。

## CASE-262 分支删除失败只返回 warning 不阻断合入收尾

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：20261026-flow-stability#AC-2
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 平台已合入但远端分支删除失败。

### 步骤

1. 运行 merge 或 close 并观察结果。

### 输入

- 远端删除接口返回权限或服务错误。

### 预期结果

合入或收尾仍成功，本机清理继续，结果 warnings 记录未删除分支。

## CASE-264 check 不要求用例回指 taskId#AC

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 需求与设计已确认，已有全局用例与通过验证

### 步骤

1. 登记关联 AC 为无的用例并实现测试
2. verify 绑定 AC 与 CASE
3. 运行 check

### 输入

- 任务 AC、CASE、通过测试

### 预期结果

用例关联 AC 为无时，只要 verify 记录 AC→测试→CASE 且测试通过，check/accept 不因缺少 task#AC 回指失败

## CASE-271 requirement-file 旧标题可映射到使用场景

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/req-scene-heading.md`

### 前置条件

- 存在含旧标题的结构化需求文件

### 步骤

1. start --requirement-file 指向该文件
2. 核对 task 需求首节

### 输入

- 旧标题小节正文

### 预期结果

含旧首节标题的结构化 requirement-file 解析进「使用场景」槽位，不落入 extras；新渲染标题为「使用场景」

## CASE-274 requirement-file 导入 specs 中的 AC-n 且无对照列表

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/ac-criteria-link.md`

### 前置条件

- specs 文件含「验收条件」与 - AC-n: 正文；或含历史别名「验收条件（稳定）」

### 步骤

1. 运行 start --requirement-file 指向该 specs；检查 task.md 验收条件

### 输入

- 含 AC-1/AC-2 的 specs 需求文件

### 预期结果

任务验收条件为同一套 AC-n 正文；可解析历史别名；无 LIB- 前缀与「对照」平行列表

## CASE-276 默认分支改 specs 时 check 过程门禁

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 任务未验收；检出在 main 或 master；相对基线有 .tiller/specs/ 改动

### 步骤

1. 在默认分支工作区改动 .tiller/specs 下文件
2. 运行 tiller check <任务>

### 输入

- 分支 main；变更路径 .tiller/specs/...

### 预期结果

check 在 main/master 且变更含 .tiller/specs/ 时返回含过程卫生/specs/worktree 提示的 issue，ready 为 false

## CASE-277 任务分支改 specs 不触发默认分支门禁

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 检出在 feat/<任务编号> 等任务分支；有 specs 改动

### 步骤

1. 在任务 worktree/分支改 .tiller/specs
2. 运行 tiller check

### 输入

- 分支 feat/20261026-specs-worktree-gate

### 预期结果

在含任务编号的任务分支上改 .tiller/specs/ 时，check 不因本 specs 默认分支门禁失败

## CASE-279 pr 经 API 创建真实 PR 并返回 URL

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/flow-exec-stability.md`

### 前置条件

- 任务已验收且任务记录已提交

### 步骤

1. 运行 tiller pr <id>（mock fetch）

### 输入

- 按用例描述准备正常输入及必要的边界输入。

### 预期结果

具备 token 时 tiller pr 推送分支并调用平台 API 创建 PR/MR，结果含 url/number；缺 token 中文失败

## CASE-280 worktree 根 close 可删本地任务分支

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/flow-exec-stability.md`

### 前置条件

- 任务分支在 worktree 检出；任务记录可仅存在于该 worktree

### 步骤

1. 在 worktree 路径执行 close 或等价清理

### 输入

- 按用例描述准备正常输入及必要的边界输入。

### 预期结果

从任务 worktree 根执行 close/merge 时能读取仅存在于该检出的任务记录；缺少合入证明时拒绝清理，证明合入后才删除本地任务分支，远端已不存在不失败

## CASE-281 doctor 过程卫生扫描与退出码

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/flow-exec-stability.md`

### 前置条件

- 对应模块与运行环境可用。

### 步骤

1. 在临时仓构造脏改与干净状态分别运行 doctor

### 输入

- 按用例描述准备正常输入及必要的边界输入。

### 预期结果

tiller doctor 扫描基线/默认分支 specs 脏改/残留任务分支等并给出通过与否退出码

## CASE-283 重复 close 与合入后不改共享 task.md

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/flow-exec-stability.md`

### 前置条件

- 对应模块与运行环境可用。

### 步骤

1. 模拟已验收合入后 close 两次并检查 task.md mtime/内容

### 输入

- 按用例描述准备正常输入及必要的边界输入。

### 预期结果

合入后 close 不改写共享 task.md；对本机已清理任务重复 close 安全成功或明确已清理

## CASE-285 任务记录仅在 worktree 时 pr 不误报缺失

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/flow-exec-stability.md`

### 前置条件

- 任务在任务 worktree 中完成验收并提交，主仓工作树没有 .tiller/task/<id>/

### 步骤

1. 在任务 worktree 根运行 tiller pr <id> --draft-only

### 输入

- worktree 内存在已提交的 task.md，主仓对应目录不存在

### 预期结果

成功生成草稿，不因主仓缺少任务目录而 TASK_NOT_FOUND

## CASE-286 任务在所有相关检出均不存在时 pr 仍报缺失

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/flow-exec-stability.md`

### 前置条件

- 主仓与当前 worktree 均不存在 .tiller/task/<id>/task.md

### 步骤

1. 在 worktree 根运行 tiller pr <id> --draft-only

### 输入

- 任务编号在两个检出都没有对应记录

### 预期结果

仍以 TASK_NOT_FOUND 失败，错误码不因检出解析改变

## CASE-287 start 后 worktree 可读 task.md

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/dogfood-hygiene.md`

### 前置条件

- 干净工程已 init 且基线已合入

### 步骤

1. 执行 tiller start 创建任务与 worktree
2. 检查 worktree 内任务记录路径

### 输入

- 按用例描述准备正常输入及必要的边界输入。

### 预期结果

start 返回后任务 worktree 内存在 .tiller/task/<id>/task.md，无需从 primary 拷贝即可继续流程

## CASE-288 合入后 doctor 认 init 基线

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/dogfood-hygiene.md`

### 前置条件

- initBaseline pending 且平台 PR 已合入（祖先或 API）

### 步骤

1. 运行 tiller doctor
2. 必要时 tiller close <init-id>

### 输入

- 按用例描述准备正常输入及必要的边界输入。

### 预期结果

init 分支经 squash/合入后 doctor init-baseline 通过；close init-id 在可证明合入时只写 local merged marker

## CASE-289 init 后 main 无未跟踪受管残留

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/dogfood-hygiene.md`

### 前置条件

- 空仓或可 init 的工程

### 步骤

1. 执行 tiller init
2. 检查默认分支 git status 受管路径

### 输入

- 按用例描述准备正常输入及必要的边界输入。

### 预期结果

首次 init 成功后默认分支工作区对受管文件无未跟踪残留（除文档化的 META 最小例外），无需 hard reset

## CASE-290 已删远端分支 close 安静

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/dogfood-hygiene.md`

### 前置条件

- 远端任务分支已被平台删除

### 步骤

1. 执行 tiller close 或 merge 触发删远端

### 输入

- 按用例描述准备正常输入及必要的边界输入。

### 预期结果

远端分支 404/422/不存在时 close/merge 无 warnings 且视为已清理

## CASE-291 init 同变更含必要 gitkeep

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/dogfood-hygiene.md`

### 前置条件

- 待 init 工程含空 src/ 与 test/ 或不含

### 步骤

1. 执行 tiller init 并检查初始化提交/变更集

### 输入

- 按用例描述准备正常输入及必要的边界输入。

### 预期结果

init/骨架同一变更集含 cases 空目录 gitkeep；若存在空 src/test 则含对应 .gitkeep，无需额外仅 gitkeep 的 main 提交

## CASE-299 init 在缺少源码或测试目录时也补 gitkeep

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/git-push-prefer.md`, `.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 待 init 工程没有 `src/` 或 `test/` 目录

### 步骤

1. 执行 `tiller init` 并检查初始化基线提交
2. 核对两个目录的占位文件内容

### 输入

- 仅有根文件与 Git 基线的空工程

### 预期结果

同一初始化变更集包含 `src/.gitkeep` 与 `test/.gitkeep`，内容为空；不覆盖或删除已有用户文件

## CASE-293 worktree 根默认读写当前任务记录

- 类型：behavior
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

在任务 worktree 根不带 --path 执行 case/confirm/verify/check 时读写该 worktree 的任务记录

## CASE-294 双份任务记录以 cwd worktree 为任务根

- 类型：behavior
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

primary 与 worktree 均有可区分 task.md 时 cwd=worktree 的任务根为 worktree，显式 primary 路径仍读 primary

## CASE-295 worktree 写入不镜像 primary

- 类型：behavior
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

worktree 内确认与验证写入只修改当前任务检出，primary 任务记录保持原内容

## CASE-296 worktree 交付仍从 primary 推送与清理

- 类型：behavior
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

cwd=worktree 创建真实 PR 时推送和平台 API 使用 primary；close 仍从 primary 拆除 worktree 与删除本地分支

## CASE-302 start 不在 primary 留任务记录种子

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/soft-friction-rootfixes.md`

### 前置条件

- 已 init 的 Git 工程

### 步骤

1. 运行 tiller start
2. 检查 primary 与 worktree 任务目录

### 输入

- 标准 small/standard start 参数

### 预期结果

start 后 primary 无 .tiller/task/<id>/，worktree 内可读 task.md 并可继续 confirm

## CASE-303 confirm/accept 自动提交任务记录

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/soft-friction-rootfixes.md`

### 前置条件

- 任务已 start，交付物已提交或可接受空提交场景

### 步骤

1. 运行 tiller confirm/accept
2. 检查 git status 中任务记录已干净且有 chore 提交

### 输入

- requirements/design/acceptance 门禁

### 预期结果

confirm/accept 后本任务 .tiller/task/<id>/ 已提交，无需手搓即可通过 pr 记录干净门禁

## CASE-307 standard 设计前 verify 拒绝且可 clear-premature

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/soft-friction2-init-verify.md`

### 前置条件

- standard 任务已确认需求、尚未确认设计。

### 步骤

1. 运行 `tiller verify <id> --criterion AC-1 --test ...`。
2. 若历史已有过早 verify 段，运行 `tiller verify <id> --clear-premature` 后再确认设计。

### 输入

- 有效测试引用。

### 预期结果

步骤 1 以 `VERIFY_BEFORE_DESIGN` 失败且不写入验证段。clear-premature 清除设计确认前的 verify 段后，过程卫生不再因错序 verify 阻断设计确认后的 check。

## CASE-308 close 不向 primary 复制任务记录

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/no-close-materialize.md`

### 前置条件

- 已验收任务仅存在于任务 worktree（primary 无 `.tiller/task/<id>/`）。

### 步骤

1. 运行 `tiller close <id> --reason "..."`。
2. 检查 primary 是否出现未跟踪任务树。
3. 将已验收记录落到默认分支（模拟合入快进）后再 `reopen`。

### 输入

- 已验收任务与关闭原因。

### 预期结果

close 后 primary 无未跟踪 `.tiller/task/<id>/`；合入模拟后可 reopen 继续交付。

## CASE-309 合入后重复 close 保持共享记录安全

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/no-close-materialize.md`

### 前置条件

- 已验收任务记录已合入默认分支（primary 跟踪 `.tiller/task/<id>/task.md`）。

### 步骤

1. 运行 `tiller close <id>` 两次。
2. 检查共享 task.md 内容不变。

### 输入

- 合入后的已验收任务与关闭原因。

### 预期结果

两次 close 均成功；共享 task.md 不被改写。

## CASE-310 合入或关闭后 primary 无未跟踪任务树且可快进

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/hygiene-invariants.md`

### 前置条件

- 已验收任务拥有任务 worktree，平台远端默认分支包含任务提交

### 步骤

1. 通过平台 API squash merge 或手动 close 清理任务 worktree
2. 检查 primary 的 .tiller/task/<id>/ 与 git status
3. 在干净 primary 上 fetch 后执行 git merge --ff-only origin/main

### 输入

- 已合入或已验收任务、干净默认分支与远端任务提交

### 预期结果

merge/close 后 primary 不出现 tiller materialize/种子产生的未跟踪 .tiller/task/<id>/；fetch 后可在干净工作区快进，任务记录以跟踪文件进入默认分支

## CASE-311 短目标 start 生成可确认的结构化需求骨架

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/hygiene-invariants.md`

### 前置条件

- tiller 已在 PATH，Git 工程可创建任务 worktree

### 步骤

1. 仅用单行 --requirement 和至少一个 --criterion 运行 start
2. 检查任务需求的使用场景、目标、业务范围、关键行为、异常与边界、验收条件
3. 不手工补空模板，直接运行 confirm requirements

### 输入

- 单行短目标与至少一个 AC

### 预期结果

需求含完整结构；短目标写入使用场景与目标；生成内容达到最低完整度可直接 confirm；--requirement-file 仍以文件内容为准

## CASE-314 0.5.0 发布契约与完整质量门禁保持覆盖

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/hygiene-invariants.md#验收条件`

### 前置条件

- tiller 工程与发布脚本可用。

### 步骤

1. 检查版本契约、MIT 许可证、全量测试入口和安装包冒烟入口。

### 输入

- package.json、LICENSE、README.md、src/cli.ts、test/suites.json 与 scripts/package-smoke.mjs。

### 预期结果

版本保持 0.5.0；LICENSE 为标准 MIT 且版权为 2026 ChukiChen；package.json 声明 MIT；README 链接 LICENSE；全量测试与安装包冒烟入口均存在且指向当前发布包

## CASE-315 doctor 从 active worktree 读取进行中任务

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/lifecycle-truth.md#1-doctor-以-active-worktree-为任务真相`

### 前置条件

- primary 没有 `.tiller/task/<id>/task.md`。
- 任务分支已挂载 active worktree，任务记录只存在于该 worktree，且仍有未覆盖 AC。

### 步骤

1. 从 primary 运行 `tiller doctor`。
2. 检查 AC 覆盖项是否包含该 worktree 任务及未覆盖 AC。
3. 移除 worktree 任务记录后再次运行 `tiller doctor`。

### 输入

- 仅存在于任务 worktree 的进行中任务记录。

### 预期结果

doctor 发现并检查 worktree 任务，报告未覆盖 AC，不因 primary 缺少任务目录而全绿；active 任务分支缺少记录时明确失败而非跳过。

## CASE-316 close 缺少合入证明时保留任务事实

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/lifecycle-truth.md#2-close-以合入证明约束破坏性清理`

### 前置条件

- 任务已验收且记录和 worktree 仍只存在于任务分支。
- 默认历史、跟踪的任务记录和平台合入状态均不能证明任务分支已合入。

### 步骤

1. 运行 `tiller close <id> --reason "..."`。
2. 检查任务 worktree、`.tiller/local/<id>/` 与分支仍在。
3. 提供已合入证明后再次运行 close。
4. 当前检出没有可读取记录时阅读结果的 `next`。

### 输入

- 未合入的已验收任务与关闭原因。

### 预期结果

首次 close 以稳定错误拒绝破坏性清理；证明合入后才清理。清理后没有可读任务记录时不提示执行 `tiller reopen`。

## CASE-317 accepted abandon 从 worktree 子目录先拒绝并可重试

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：AC-1, AC-3
- 需求：`.tiller/specs/modules/workflow/abandon-parent-cwd-pack.md`

### 前置条件

- 任务已验收，任务记录只在任务 worktree；primary 不需要具备提交能力。
- 命令 cwd 位于任务 worktree 的子目录。

### 步骤

1. 从任务 worktree 子目录运行 `tiller close <id> --reason "..." --abandon`，检查非零与先切出提示。
2. 切到 primary 重试同一命令，检查成功、HEAD 不变、worktree 与 `.tiller/local/<id>/` 已删除、本地任务分支已消失。
3. 检查 primary 没有新增任务记录或放弃提交，结果不提示 reopen。

### 输入

- 仅存在于 worktree 的已验收任务、worktree 子目录 cwd 与 primary 的 Git index 锁。

### 预期结果

abandon 先切出占用中的 cwd，再清理 worktree、本机目录与分支；不需要 primary 可写，不写共享记录也不提交，清理后无记录可读属预期。

## CASE-318 合入证明绑定当前分支 tip

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/requirements.md`

### 前置条件

- 任务已验收，平台保留同 head 分支的多次历史 merged PR/MR
- 本地任务分支与当前 tip 可读取

### 步骤

1. 查询同分支 merged PR/MR 时逐条比对 head tip 与当前任务分支 tip
2. 历史 merged tip 均未命中时运行 close，随后提供命中当前 tip 的 merged 记录

### 输入

- 同分支多个旧 head.sha 或 GitLab 等价 tip，以及当前分支 tip

### 预期结果

仅当前 tip 命中 merged PR/MR 时关闭成功；无命中时返回 CLOSE_MERGE_PROOF_MISSING 并保留 worktree、本机目录和分支

## CASE-322 accepted 未合入任务从 primary abandon 只清理本机

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：AC-1, AC-3
- 需求：`.tiller/specs/modules/workflow/abandon-parent-cwd-pack.md`

### 前置条件

- 任务已验收但 PR/MR 尚未合入，任务记录仍只在任务 worktree。
- 命令 cwd 位于 primary。
- primary 不需要具备提交能力。

### 步骤

1. 从 primary 运行 `tiller close <id> --reason "..." --abandon`。
2. 检查 primary 任务记录与最新提交未变化。
3. 检查任务 worktree、`.tiller/local/<id>/` 和本地任务分支均已清理。
4. 运行 `tiller reopen <id> --reason "..."`。

### 输入

- 已验收但未合入的任务与放弃原因。

### 预期结果

abandon 接受已验收但未合入任务；只清理本机任务事实，不写共享记录或提交；reopen 因记录不存在失败。

## CASE-323 PR 创建按 head branch 与 SHA 幂等

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/hygiene-invariants.md#2026-10-28-整包收口不变式`

### 前置条件

- 同一任务分支已推送到平台，平台存在或刚创建同 head branch 与 head SHA 的开放 PR/MR。
- 第一次创建可能已落库但响应丢失。

### 步骤

1. 在已有同 head 开放 PR/MR 时再次运行 `tiller pr <id>`。
2. 模拟平台创建成功但响应丢失后重试 `tiller pr <id>`。
3. 统计平台创建请求与返回编号。

### 输入

- 同一分支、同一提交 SHA 的开放 PR/MR 与丢失的创建响应。

### 预期结果

创建前与创建失败后都按 head branch+SHA 查重；命中时复用已有编号和 URL，不产生同树重复 PR/MR。

## CASE-324 requirement-file 保留嵌套关键行为

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/hygiene-invariants.md#2026-10-28-整包收口不变式`

### 前置条件

- 稳定需求文件在 `## 关键行为` 下使用多个 `###` 子标题描述行为。

### 步骤

1. 使用 `--requirement-file` 启动任务。
2. 读取任务记录的 `### 关键行为`。
3. 检查子标题是否仍在关键行为内并保持层级。

### 输入

- 含嵌套 `###` 关键行为的 specs 文件。

### 预期结果

任务记录保留完整子标题和正文，层级仍从属于 `### 关键行为`，不折叠进目标或丢成顶层摘要。

## CASE-328 cleanup 如实报告日志随任务本机目录清理

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：无
- 需求：`.tiller/specs/modules/workflow/requirements.md`, `.tiller/specs/modules/workflow/lifecycle-truth.md`

### 前置条件

- 任务日志曾位于 .tiller/local/<id>/logs，close/merge 将拆除整棵任务本机目录

### 步骤

1. 执行 close 或 merge cleanup 并读取 JSON

### 输入

- 日志文件存在且日志目录随任务本机目录一并删除

### 预期结果

logsRemoved 为 true，不再因日志目录已随后续本机目录删除而误报 false

## CASE-347 LF/CRLF 确认与 primary 收尾稳定

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：AC-1
- 需求：`.tiller/specs/modules/workflow/windows-fresh-hygiene.md`

### 前置条件

- Windows 工程启用 core.autocrlf；同一任务正文存在 LF、CRLF 与孤立 CR 变体

### 步骤

1. 在 CRLF 任务上确认需求与设计，模拟合入后以 LF 检出 primary，再执行 close/resume
2. 修改设计实质内容后重新核对确认

### 输入

- 换行不同但字符相同的任务正文；一份实质不同的设计正文

### 预期结果

换行变体得到同一设计/交付摘要且确认继续有效；实质内容变化使对应确认失效，close/resume 不因换行误报

## CASE-351 孤立 CR 任务记录保持阶段、确认与验证事实

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：AC-1
- 需求：`.tiller/specs/modules/workflow/windows-residual-hardening.md`

### 前置条件

- 存在已确认且已验证的合格任务记录

### 步骤

1. 分别把任务正文与 sidecar 的新行改为 LF、CRLF、孤立 CR
2. 执行 resume 并读取阶段、验收点、确认与验证
3. 修改一条实质正文或验证事实后重新核对

### 输入

- 仅换行不同的三份任务记录，以及一份实质内容不同的记录

### 预期结果

LF、CRLF、孤立 CR 三种任务字节变体得到相同验收点、阶段、确认和验证事实；resume 不回退为已开始且不改写正文；实质内容变化仍使对应确认或验收失效

## CASE-353 Windows junit-maven 直接 verify 启动真实 Maven 并核实默认报告

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：AC-1
- 需求：`.tiller/specs/modules/workflow/surefire-abandon.md`

### 前置条件

- Windows 环境可用 cmd.exe、Maven 与 JDK，Java fixture 可生成 Surefire 报告

### 步骤

1. 对通过的测试执行 tiller verify junit-maven
2. 对失败测试执行 tiller verify junit-maven
3. 移除或破坏默认报告后再次执行

### 输入

- 通过和失败的真实 Maven 测试选择器，以及缺失/损坏报告场景

### 预期结果

Windows 上 tiller verify 启动真实 mvn.cmd；通过时从默认 `target/surefire-reports` 核实唯一测试，失败退出码原样传播，报告缺失或测试失败时不得记为通过

## CASE-355 abandon 清理中途失败保留恢复记录并可重试

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：AC-1
- 需求：`.tiller/specs/modules/workflow/abandon-parent-cwd-pack.md`

### 前置条件

- 从 primary 执行 close --abandon，worktree 已拆除而任务分支删除被锁定

### 步骤

1. 锁定任务分支的 ref 后执行 close --abandon
2. 核对退出码、ok、错误码、恢复记录与分支残留
3. 解除锁定后从 primary 重试并核对完整清理

### 输入

- accepted 任务、被锁定的任务分支 ref 与 primary cwd

### 预期结果

close --abandon 在清理开始后失败时非零退出、ok:false、错误码 TASK_CLEANUP_FAILED，结果不含已放弃阶段；恢复记录与分支保留，重试后完整清理

## CASE-356 abandon 父 cwd 预检、恢复记录与重试

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：AC-1, AC-3
- 需求：`.tiller/specs/modules/workflow/abandon-parent-cwd-pack.md`

### 前置条件

- 已建立并验收的 worktree 任务

### 步骤

1. 从 worktree nested 目录执行 close --abandon
2. 解除占用后从 primary 重试

### 输入

- 父 shell cwd 位于待删任务目录，且清理中途存在分支失败

### 预期结果

首次非零且记录可读；primary 重试完整清理，不写 primary task.md 或产生 abandon 提交

## CASE-358 check 只读不写 task.md

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：AC-4
- 需求：`.tiller/specs/modules/workflow/abandon-parent-cwd-pack.md`

### 前置条件

- 任务记录已确认

### 步骤

1. 记录 task.md 与工作区状态后执行 tiller check

### 输入

- 会产生 selfCheck 输出的未验收任务

### 预期结果

task.md 字节不变，工作区无新增脏改；结果只从输出返回

## CASE-359 verify 最大编号与 PR 当前有效

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：AC-5
- 需求：`.tiller/specs/modules/workflow/abandon-parent-cwd-pack.md`

### 前置条件

- task.md 已有非连续 run-N，且存在历史 failed 与当前 passed

### 步骤

1. 再次执行 verify 并生成 PR 草稿

### 输入

- run-5 历史记录与当前通过测试

### 预期结果

新记录从 run-6 递增；PR 只把当前通过标为当前有效，历史 failed 不混入

## CASE-363 Windows 下任务发现、resume 与 doctor 使用 POSIX 相对路径

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：AC-1
- 需求：`.tiller/specs/modules/workflow/code-quality-refactor.md`

### 前置条件

- 工程存在活跃任务 worktree 记录

### 步骤

1. 在 Windows 或模拟分隔符环境下执行 discoverTaskIds、resume 与 doctor

### 输入

- 位于 .tiller/local/<id>/worktrees 下的任务记录路径

### 预期结果

返回 POSIX 相对路径且不触发不安全的相对路径错误

## CASE-367 代码质量优化全量校验与测试契约同步通过

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：AC-5
- 需求：`.tiller/specs/modules/workflow/code-quality-refactor.md`

### 前置条件

- 重构实现与新增回归测试已就位

### 步骤

1. 执行 lint、typecheck、build 与全量测试套件

### 输入

- 任务 worktree 完整源码与测试套件

### 预期结果

所有静态检查、构建与测试套件均零失败通过

## CASE-376 start 生成纯人读 task.md 与按 11 类任务冻结 stages 的 state.json

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：AC-1
- 需求：`.tiller/specs/modules/workflow/task-state-stats.md`

### 前置条件

- 已初始化 Git 工程

### 步骤

1. 对不同 type 与 small/standard 执行 tiller start
2. 检查生成的 task.md 与 state.json 内容

### 输入

- 11 种任务类型与 small/standard 组合

### 预期结果

task.md 无 HTML 注释且不含确认/验证/评审段；state.json 为格式化 JSON 并冻结对应 stages 环节清单

## CASE-377 状态写操作只更新 state.json 且 check/resume 实时校验正文与代码防伪

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：AC-2
- 需求：`.tiller/specs/modules/workflow/task-state-stats.md`

### 前置条件

- 已通过 start 创建任务并生成 task.md 与 state.json

### 步骤

1. 依次执行 confirm、verify、review、accept、reopen 并对比 task.md 字节
2. 修改 task.md 正文或范围内代码后运行 check 与 resume

### 输入

- 标准任务与正文/代码漂移改动

### 预期结果

流程写操作不改写 task.md，仅更新 state.json 的环节状态与 attempts；漂移后 check 与 resume 实时检出 invalidated 且不盲信静态 passed

## CASE-378 11 种任务类型按各自必需环节执行门禁与验收

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：AC-3
- 需求：`.tiller/specs/modules/workflow/task-state-stats.md`

### 前置条件

- 已初始化工程

### 步骤

1. 分别验证 documentation/research/review/validation/operations/bugfix/migration 任务流转

### 输入

- 非代码任务、bugfix、operations、migration(standard)

### 预期结果

6 类非代码任务不强求单元测试；bugfix 显式追踪 baseline-fail；migration(standard) 要求 review 通过；review 任务要求评审无阻塞项

## CASE-379 文档、受管资源与全量测试契约保持一致且版本维持 0.5.0

- 类型：behavior
- 优先级：medium
- 模块：workflow
- 关联 AC：AC-5
- 需求：`.tiller/specs/modules/workflow/task-state-stats.md`

### 前置条件

- 完成源码、文档、受管资源与测试同步

### 步骤

1. 运行 lint、typecheck、build、rules 与全量测试及 package smoke

### 输入

- 受管文档、specs、cases 与打包产物

### 预期结果

必读文档满足字符预算、受管摘要一致、版本保持 0.5.0 且全量测试通过

## CASE-381 workspace start 仅在管理仓 worktree 创建任务记录且不污染业务仓

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：AC-1
- 需求：`.tiller/specs/modules/workflow/workspace-single-task-record.md`

### 前置条件

- 已初始化含多个业务仓的 workspace 工程且各仓均有初始提交

### 步骤

1. 在 workspace 工程执行 tiller start 创建任务
2. 检查 management 与各业务仓 worktree 内的 .tiller/task/<id>/ 目录及 git status

### 输入

- 按用例描述准备正常输入及必要的边界输入。

### 预期结果

仅 management worktree 存在 task.md 与 state.json，所有业务仓 worktree 不含 .tiller/task/<id>/ 且 git status 干净

## CASE-382 workspace 状态写操作仅刷新管理仓 worktree 不向业务仓同步 state.json

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：AC-2
- 需求：`.tiller/specs/modules/workflow/workspace-single-task-record.md`

### 前置条件

- 已在 workspace 工程完成 start，且管理仓与业务仓 worktree 已就绪

### 步骤

1. 执行 confirm 等状态写入，并在业务仓预置残留 state.json 检验是否被改写
2. 核对管理仓与业务仓 worktree 中 state.json 状态

### 输入

- 按用例描述准备正常输入及必要的边界输入。

### 预期结果

confirm/verify/accept 等状态更新只更新 management worktree 的 state.json，即使业务仓存在同名残留文件也不会被改写或同步

## CASE-383 workspace 业务仓 worktree 目录内执行命令稳定解析回管理仓 worktree

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：AC-3
- 需求：`.tiller/specs/modules/workflow/workspace-single-task-record.md`

### 前置条件

- 已初始化 workspace 工程并启动任务，管理仓与业务仓 worktree 均存在

### 步骤

1. 在业务仓 worktree（含存在残留任务目录与缺失 worktrees.json 场景）调用 resolveTaskCheckout 与任务命令
2. 验证返回的 taskRoot 为 management worktree 且命令正常执行

### 输入

- 按用例描述准备正常输入及必要的边界输入。

### 预期结果

从业务仓 worktree 及其子目录执行 resolveTaskCheckout 与任务命令均解析到 management worktree，即使业务仓存在残留任务目录或缺少 worktrees.json 也不误判

## CASE-384 verify 记录精确 durationMs 且 state.json 自动维护闭环 timing

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：AC-1
- 需求：`.tiller/specs/modules/workflow/ai-efficiency-metrics.md`

### 前置条件

- 已创建并确认需求与设计的任务工作树

### 步骤

1. 执行 verify 并构造含人工门禁等待与超阈闲置的时间序列

### 输入

- 含门禁等待、长闲置与 verify 精确区间的任务事件

### 预期结果

verifications 记录非负整数 durationMs，state.json timing 满足 wallClockMs = activeMs + humanWaitMs + idleMs 且 verifyMs <= activeMs，门禁等待与长闲置不计入 activeMs 且 byStage 准确分布

## CASE-385 多维度人工基线自动计算与 complexity/estimate 人工强制覆盖

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：AC-2
- 需求：`.tiller/specs/modules/workflow/ai-efficiency-metrics.md`

### 前置条件

- 任务工作树存在不同类型、复杂度或工程系数配置

### 步骤

1. 分别以默认公式、project.json 覆盖系数与 --estimate/--complexity 推进任务

### 输入

- 标准 feature、高难 bugfix、research 及 --estimate 覆盖参数

### 预期结果

默认按非编码底噪与去噪多维模型计算 effort（source=formula，支持 project.json 覆盖系数）；传 --complexity 与 --estimate 后置 source=manual、保留 formulaMs 且后续写命令不覆写

## CASE-393 规格同步豁免状态持久化、check 只读、安全校验与历史兼容

- 类型：behavior
- 优先级：high
- 模块：workflow
- 关联 AC：AC-4
- 需求：`.tiller/specs/modules/workflow/spec-sync-gate.md`

### 前置条件

- 存在带 specSync 豁免的新任务与不含 specSync 的历史已验收任务

### 步骤

1. 检查 state.json 持久化、不安全理由拦截、check 只读与历史已验收任务复核
2. 验证引用旧 specs 但未改动 specs/context 且无豁免时 check 输出精准回写提示

### 输入

- 含密钥/本机路径的豁免理由、历史已验收 state.json、旧 specs 引用任务

### 预期结果

豁免写入 state.json 且拦截不安全理由，check 零写盘并保留精准未回写提示，历史已验收任务不追溯阻断
