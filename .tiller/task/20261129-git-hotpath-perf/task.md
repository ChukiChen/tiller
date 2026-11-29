# Git 子进程热路径纯串行优化

<!-- tiller-task:v1 {"version":1,"id":"20261129-git-hotpath-perf","type":"improvement","size":"standard","created":"2026-11-29T02:25:09.359Z","base":"2501a842a19aeeb4a0c22af992ce62228448f2f4","scope":["src","test",".tiller/cases",".tiller/specs",".tiller/context"],"format":"structured"} -->

## 需求

### 使用场景

- 场景：以纯串行方式消除 tiller 核心流程中 O(N)、O(AC×Case) 与重复的 Git 子进程调用，在不引入并发且保持全部摘要、检查与边界语义兼容的前提下，大幅降低单命令与全量测试耗时。

### 目标

短目标：以纯串行方式消除 tiller 核心流程中 O(N)、O(AC×Case) 与重复的 Git 子进程调用，在不引入并发且保持全部摘要、检查与边界语义兼容的前提下，大幅降低单命令与全量测试耗时。

交付结果须满足下列验收条件。

<!-- 引用已有 specs，不复制规格全文。 -->

### 业务范围

<!-- 业务做/不做/假设和防跑偏约束；交付路径只记录在任务范围，不在此枚举。 -->
- 做：完成短目标“以纯串行方式消除 tiller 核心流程中 O(N)、O(AC×Case) 与重复的 Git 子进程调用，在不引入并发且保持全部摘要、检查与边界语义兼容的前提下，大幅降低单命令与全量测试耗时。”，并满足验收条件。
- 不做：超出该短目标与验收条件的额外行为变更。
- 假设与待确认：短目标已由用户提供；实现细节以设计确认或现有规格为准。

### 关键行为

<!-- 写用户可观察行为；不塞长命令或实现步骤。 -->
- AC-1：treeDigest 在 Git 工作树以 O(1) 次数批量计算摘要且与旧实现及 treeDigestAtCommit 一致，非 Git 目录零无效 git 调用
- AC-2：caseChangedSinceBase 按相对基线变更剪枝并按文件缓存旧内容，消除 O(AC×Case) 重复 git show
- AC-3：acceptFlow 消除双跑自检，evaluateFlow 与 releaseChecklist 复用单次只读 Git 快照且严格串行
- AC-4：project-root、worktree、startFlow、commitTaskRecords 与 init-baseline 削减重复串行 git 与冗余身份查询并保持边界语义不变
- AC-5：新增覆盖 AC-1 至 AC-4 的自动化测试与全局用例，lint/typecheck/build 无回归并输出同等 concurrency=2 下的量化提速对比
- AC-6：pr、branch-cleanup 交付链路消除重复串行 git，cli.ts 按子命令动态懒加载降低冷启动耗时
- AC-7：测试层通过常驻单子进程 CLI 桥与进程级夹具模板复用、懒启动 git-origin 及精简 syncFixturePaths 消除冷启动与重复搭建，保持默认 concurrency=2 且不弱化测试
- AC-8：AC-1 至 AC-8 全套用例与 lint/typecheck/build/check 全部通过，输出原始基线、阶段一与最终同等 concurrency=2 下的完整量化对比且零新增回归

### 异常与边界

- 输入无效、依赖或权限不可用时返回明确错误，不静默降级。
- 未满足任一验收条件时不得声明完成。

### 验收条件

- AC-1: treeDigest 在 Git 工作树以 O(1) 次数批量计算摘要且与旧实现及 treeDigestAtCommit 一致，非 Git 目录零无效 git 调用
- AC-2: caseChangedSinceBase 按相对基线变更剪枝并按文件缓存旧内容，消除 O(AC×Case) 重复 git show
- AC-3: acceptFlow 消除双跑自检，evaluateFlow 与 releaseChecklist 复用单次只读 Git 快照且严格串行
- AC-4: project-root、worktree、startFlow、commitTaskRecords 与 init-baseline 削减重复串行 git 与冗余身份查询并保持边界语义不变
- AC-5: 新增覆盖 AC-1 至 AC-4 的自动化测试与全局用例，lint/typecheck/build 无回归并输出同等 concurrency=2 下的量化提速对比
- AC-6: pr、branch-cleanup 交付链路消除重复串行 git，cli.ts 按子命令动态懒加载降低冷启动耗时
- AC-7: 测试层通过常驻单子进程 CLI 桥与进程级夹具模板复用、懒启动 git-origin 及精简 syncFixturePaths 消除冷启动与重复搭建，保持默认 concurrency=2 且不弱化测试
- AC-8: AC-1 至 AC-8 全套用例与 lint/typecheck/build/check 全部通过，输出原始基线、阶段一与最终同等 concurrency=2 下的完整量化对比且零新增回归

## 设计

### 方案

1. **批量 Git 基础能力与身份查询合并（`src/git.ts`）**：
   - 新增 `runGitWithInput()` 支持向 `git` 子进程标准输入喂入批量路径/对象列表（零并发，单次串行调用）。
   - 新增 `readGitIdentity()`，以单次 `git config --get-regexp '^user\.(name|email)$'` 替代原有的两次并发/串行 `git config` 查询，供 `assertGitIdentity`、`commitTaskRecords`、`createCommit` 与 `resolveConfirmer` 复用。
2. **O(1) `treeDigest()` 与精确 Git 归一化（`src/flow-git.ts`）**：
   - 继承 `.tiller/specs/modules/verification/design.md` 第 7 节语义：通过单次 `git ls-files -s -z` 读取索引内所有已跟踪文件的 blob OID（仅保留 stage=0 且模式为 `100644`/`100755`/`120000` 的普通文件与符号链接），结合单次 `git --no-optional-locks status --porcelain=v1/v2 -z -uall` 识别工作区脏文件、未跟踪文件、删除文件与冲突文件（严格处理 `R`/`C` 双 NUL 字段）。
   - 干净已跟踪文件（且 `.gitattributes` 未脏）直接采用索引 blob OID；工作区修改/未跟踪/冲突的普通文件通过单次 `git hash-object --stdin-paths` 批量计算（符号链接沿用 `readlink` + `contentDigest`）；非 Git 工作树直接 `walkFiles` + 纯 Node `contentDigest`，不逐文件拉起失败的 `git hash-object`。
3. **单次命令级只读 Git 快照 `FlowGitSnapshot`（`src/flow-git.ts`、`src/flow-check.ts`、`src/release.ts`）**：
   - 生命周期严格限定在单次 `evaluateFlow()` 调用内，全过程严格串行执行，不引入跨命令缓存或命令内 `Promise.all` 并发拉起 `git`。
   - 用单次 `git --no-optional-locks status --porcelain=v2 --branch -z -uall` 同时获取：是否 Git 工作树、`HEAD` 提交 OID、当前分支名、全部暂存/工作区/未跟踪改动，替代原有重复的 `is-inside-work-tree`、`branch --show-current`、`rev-parse HEAD`、3 遍 `scopedWorkingChanges`/`dirtyTaskScope`。
   - 用单次 `git diff --name-status -z <base>` 同时支撑 `changedFiles`、`weakensTests` 删除/修改测试清单及 `caseChangedSinceBase` 变更文件剪枝；当 `HEAD === base` 时直接跳过 `git log <base>..HEAD`。
   - `weakensTests` 与 `caseChangedSinceBase` 对确实发生变更的测试/用例文件，按文件路径去重并通过单次 `git cat-file --batch` 批量读取 `<base>:<path>` 内容，消除 O(K) 与 O(AC×Case) 重复 `git show`。
   - `releaseChecklist` 接收可选快照参数，直接复用已解析的 `ls-files` 跟踪集、`status` 脏工作树与提交存在性。
4. **消除 `acceptFlow` 双跑与入口热路径冗余（`src/flow.ts`、`src/project-root.ts`、`src/task-worktrees.ts`、`src/init-baseline.ts`、`src/confirmer.ts`）**：
   - `acceptFlow` 保留 `resolveTaskCheckout` 入口契约，在单次工程锁内仅执行一次 `readTask`、`specMountIssues` 与 `evaluateFlow`，再直接写入并提交验收确认，彻底消除双跑。
   - `resolveProjectRoot` 先检查候选目录 `.git`：`isDirectory()` 且位于 `/.tiller/local/` 之外直接返回主检出（0 次 `git`）；linked worktree 的 `.git` 为文本文件 `gitdir: .../.git/worktrees/<name>` 时直接反推主仓根并核验 `.tiller/project.json`（0 次 `git`）；非标准或嵌套布局回退原有 `git` 解析逻辑。
   - `assertRepository` 正常路径以单次 `git rev-parse --is-inside-work-tree --show-toplevel HEAD^{commit}` 替代 3 次串行调用；`startFlow` 复⽤初次 `changedFiles` 结果给 `mirrorPrimaryDirtyIntoWorktree`；`cleanupTaskWorktrees` 去掉每棵 worktree 拆除后多余的逐次 `worktree prune`（保留末尾按源仓去重的统一 `prune`）；`assertInitEnvironment` 与 `createInitBaseline` 合并 3 次 `rev-parse` 并避免重复探测。
5. **交付热路径精简与 CLI 动态懒加载（`src/pr.ts`、`src/branch-cleanup.ts`、`src/cli.ts`）**：
   - `uncommittedTaskRecords` 改用单次 `git --no-optional-locks status --porcelain=v1 -z -uall -- <recordPaths>`（主仓残留检查若无 `.tiller/task/<id>` 目录则直接跳过 `git`）；`pullRequestFlow` 与 `draftPullRequest` 共享一次 `resolveTaskCheckout`；`branch-cleanup.ts` 用单次 `git branch --list` 合并分支存在与当前分支检查，且 `deleteRemote` 不再重复查询 `git remote get-url origin`。
   - `src/cli.ts` 改为按子命令动态 `import()`，避免 `--version`/`--help`/单命令执行加载全部模块图。
6. **测试层零冷启动税与夹具模板复用（`test/helpers.mjs`、`test/cli-worker.mjs`、`test/cli-runner.mjs` 及高频后置 E2E 文件）**：
   - `helpers.mjs` 通过单个常驻 CLI 子进程桥（`worker_threads` + `Atomics.wait` 转发至单个常驻 Node 子进程，保留完整 `process.chdir`/`process.env`/`stdout`/`stderr` 与退出码语义）替代 `cli()` 的 595 次冷启动；原有 `spawnCaptured`/`cliAt` 真实冷启动契约测试全部保留。
   - 进程级缓存空基线模板（`fixture`）与去绝对路径的已初始化模板（`initializedFixture`），懒启动 `git-origin-server`，精简 `syncFixturePaths` 跳过非 `repositories/` 递归 `chmod`；迁移 `pr.test.mjs`、`flow-cli.test.mjs`、`review-release.test.mjs`、`flow-hardening.test.mjs`、`gap-closure.test.mjs` 等后置测试复用初始化模板并去除 `setupRepository` 重复 `git init`。

### 失败处理

- 批量 `git hash-object --stdin-paths` 遇到含换行/特殊首引号路径或执行失败（例如扫描期间文件被并发删除）时，逐文件回退到 `fileDigest` 并沿用原有 stale-observation 跳过语义。
- `git cat-file --batch` 读取失败或对象缺失时，对单个路径按原有 `git show` 失败分支处理（用例视作新增/变更、测试视作跳过），不吞错误也不产生假通过。
- `resolveProjectRoot` 任何 `.git` 文件解析异常、路径不存在或处于非标准布局（如初始化 worktree 尚无主仓 `project.json`）时，自动回退既有 `rev-parse` + `worktree list` 路径，保证行为 100% 兼容。
- `assertRepository` 合并 `rev-parse` 失败时，回退细分检查以保留精确的 `GIT_UNAVAILABLE`、`WORKTREE_NOT_GIT_REPOSITORY` 与 `WORKTREE_HEAD_MISSING` 错误码。

### 取舍

- **选择纯串行降调用次数，放弃进程内 `Promise.all` 并发与提高测试并发度**：Windows 上多进程并发拉 `git` 仍存在进程创建与文件锁竞争且未减少实际 CPU/IO 工作量；将单次命令 `git` 调用从 45–1,400 次降至 3–5 次后，单命令纯串行即可达亚秒级，既治本又无竞态风险。
- **选择命令级临时只读快照，放弃跨命令持久缓存**：避免外部手动 `git` 操作导致缓存失效与数据陈旧。
- **选择 `git` 批量协议（`ls-files -s`、`status --porcelain=v2`、`hash-object --stdin-paths`、`cat-file --batch`），放弃引入 libgit2 原生依赖**：保持零原生编译依赖、跨平台一致，并完整保留 Git 原生 `.gitattributes` / `core.autocrlf` 语义。

### 影响与风险

- 受影响模块为 `src` 核心 Git/流程层与 `test`/`.tiller` 回归资产；所有现有导出函数签名保持向后兼容（快照为可选参数）。
- 主要风险在于 `status --porcelain=v2 -z` 与 `cat-file --batch` 的二进制/字节长度解析及特殊路径（空格、中文、重命名、符号链接、子模块、非 Git 目录）边界；通过精确按字节长度切片解析（`Buffer`）及针对性单元测试覆盖全部边界进行缓解。
- 历史用例总数断言随新增用例同步更新，不削弱任何已有断言；版本号保持 `0.5.0`，不修改 `package.json`。

### 验证入口

- `npm run lint && npm run typecheck && npm run build`
- `node --test test/git-hotpath-perf.test.mjs`
- `node --test test/flow-cli.test.mjs test/flow-hardening.test.mjs test/worktree-task-root.test.mjs test/task-worktrees.test.mjs test/review-release.test.mjs test/case-redesign.test.mjs`
- `npm test`（默认 `concurrency=2`，与 `1,724.6s` 基线同口径对比）

## 确认

| 部分 | 确认人 | 时间 | 短提交 | 原话 |
| --- | --- | --- | --- | --- |
| 需求 | ChukiChen | 2026-11-29T03:23:05.996Z | dfb6b3f1123e | 确认追加需求与设计 |
| 设计 | ChukiChen | 2026-11-29T03:23:07.298Z | cab673777bab | 确认追加需求与设计 |
| 交付验收 | ChukiChen | 2026-11-29T03:59:48.220Z | 2a86a7ec8e76 | 确认验收 |

<!-- tiller-confirm:v1 {"gate":"requirements","object":"需求正文（目标、范围与验收条件）","subject":"7aad0e960eaf5e6e6baba9bd958efde9f641a7d96891cf338ed22a5ed8f5528f","commit":"dfb6b3f1123eac955248123f210d6a3d5d4a1dbd","by":"ChukiChen","quote":"确认追加需求与设计","at":"2026-11-29T03:23:05.996Z"} -->
<!-- tiller-confirm:v1 {"gate":"design","object":"设计正文","subject":"024976ff81270de7993c93ce02c1c88e1294bb9c7cce7792de70bf2cdd7a0757","commit":"cab673777bab02380c426e2a28a3de7fefe6d66c","by":"ChukiChen","quote":"确认追加需求与设计","at":"2026-11-29T03:23:07.298Z"} -->
<!-- tiller-confirm:v1 {"gate":"acceptance","object":"当前交付（需求、设计、验证与提交）","subject":"7b392c2bbcb406e77f283073fea7c3527a78cc2f88883cbe6b488077e9941f64","commit":"2a86a7ec8e768770ee5853a4249265f6ac3985f1","by":"ChukiChen","quote":"确认验收","at":"2026-11-29T03:59:48.220Z"} -->

## 验证

### run-1
<!-- tiller-verify:v1 {"command":"node '\u002d\u002dtest-name-pattern=^CASE-368 treeDigest 在 Git 与非 Git 目录保持摘要一致且 O\\(1\\) 调用$' \u002d\u002dtest-reporter=./.tiller/local/verify-L7sIE8/reporter.mjs \u002d\u002dtest-reporter-destination=.tiller/local/verify-L7sIE8/report.jsonl test/git-hotpath-perf.test.mjs","exitCode":0,"tree":"5e1921d471f5d3ec97a9e34cfa2213e9a25b15838e9be06032cc86bd73b72612","commit":"2a86a7ec8e768770ee5853a4249265f6ac3985f1"} -->
- 条件：AC-1
- 测试：test/git-hotpath-perf.test.mjs::CASE-368 treeDigest 在 Git 与非 Git 目录保持摘要一致且 O(1) 调用
- 用例：CASE-368
- 结果：passed
- 来源：executed
- 核实：已核实
- 日志：.tiller/local/20261129-git-hotpath-perf/logs/run-6.log
- 提交：2a86a7ec8e76
- 时间：2026-11-29T03:50:58.419Z

### run-2
<!-- tiller-verify:v1 {"command":"node '\u002d\u002dtest-name-pattern=^CASE-369 caseChangedSinceBase 按变更剪枝并批量读取基线用例文件$' \u002d\u002dtest-reporter=./.tiller/local/verify-D3rsDr/reporter.mjs \u002d\u002dtest-reporter-destination=.tiller/local/verify-D3rsDr/report.jsonl test/git-hotpath-perf.test.mjs","exitCode":0,"tree":"5e1921d471f5d3ec97a9e34cfa2213e9a25b15838e9be06032cc86bd73b72612","commit":"2a86a7ec8e768770ee5853a4249265f6ac3985f1"} -->
- 条件：AC-2
- 测试：test/git-hotpath-perf.test.mjs::CASE-369 caseChangedSinceBase 按变更剪枝并批量读取基线用例文件
- 用例：CASE-369
- 结果：passed
- 来源：executed
- 核实：已核实
- 日志：.tiller/local/20261129-git-hotpath-perf/logs/run-7.log
- 提交：2a86a7ec8e76
- 时间：2026-11-29T03:51:11.881Z

### run-3
<!-- tiller-verify:v1 {"command":"node '\u002d\u002dtest-name-pattern=^CASE-370 acceptFlow 单次自检且 evaluateFlow 复用纯串行只读 Git 快照$' \u002d\u002dtest-reporter=./.tiller/local/verify-dgXQlu/reporter.mjs \u002d\u002dtest-reporter-destination=.tiller/local/verify-dgXQlu/report.jsonl test/git-hotpath-perf.test.mjs","exitCode":0,"tree":"5e1921d471f5d3ec97a9e34cfa2213e9a25b15838e9be06032cc86bd73b72612","commit":"2a86a7ec8e768770ee5853a4249265f6ac3985f1"} -->
- 条件：AC-3
- 测试：test/git-hotpath-perf.test.mjs::CASE-370 acceptFlow 单次自检且 evaluateFlow 复用纯串行只读 Git 快照
- 用例：CASE-370
- 结果：passed
- 来源：executed
- 核实：已核实
- 日志：.tiller/local/20261129-git-hotpath-perf/logs/run-8.log
- 提交：2a86a7ec8e76
- 时间：2026-11-29T03:51:22.414Z

### run-4
<!-- tiller-verify:v1 {"command":"node '\u002d\u002dtest-name-pattern=^CASE-371 入口热路径削减重复 git 调用并保持多仓与 worktree 边界语义$' \u002d\u002dtest-reporter=./.tiller/local/verify-s92IdN/reporter.mjs \u002d\u002dtest-reporter-destination=.tiller/local/verify-s92IdN/report.jsonl test/git-hotpath-perf.test.mjs","exitCode":0,"tree":"5e1921d471f5d3ec97a9e34cfa2213e9a25b15838e9be06032cc86bd73b72612","commit":"2a86a7ec8e768770ee5853a4249265f6ac3985f1"} -->
- 条件：AC-4
- 测试：test/git-hotpath-perf.test.mjs::CASE-371 入口热路径削减重复 git 调用并保持多仓与 worktree 边界语义
- 用例：CASE-371
- 结果：passed
- 来源：executed
- 核实：已核实
- 日志：.tiller/local/20261129-git-hotpath-perf/logs/run-9.log
- 提交：2a86a7ec8e76
- 时间：2026-11-29T03:51:35.198Z

### run-5
<!-- tiller-verify:v1 {"command":"node '\u002d\u002dtest-name-pattern=^CASE-372 纯串行热路径优化在无并发改动下保持稳定提速与全套无回归$' \u002d\u002dtest-reporter=./.tiller/local/verify-Osvvry/reporter.mjs \u002d\u002dtest-reporter-destination=.tiller/local/verify-Osvvry/report.jsonl test/git-hotpath-perf.test.mjs","exitCode":0,"tree":"5e1921d471f5d3ec97a9e34cfa2213e9a25b15838e9be06032cc86bd73b72612","commit":"2a86a7ec8e768770ee5853a4249265f6ac3985f1"} -->
- 条件：AC-5
- 测试：test/git-hotpath-perf.test.mjs::CASE-372 纯串行热路径优化在无并发改动下保持稳定提速与全套无回归
- 用例：CASE-372
- 结果：passed
- 来源：executed
- 核实：已核实
- 日志：.tiller/local/20261129-git-hotpath-perf/logs/run-10.log
- 提交：2a86a7ec8e76
- 时间：2026-11-29T03:51:44.562Z

### run-6
<!-- tiller-verify:v1 {"command":"node '\u002d\u002dtest-name-pattern=^CASE-373 pr 与 branch-cleanup 消除重复串行 git 且 cli\\.ts 按子命令懒加载$' \u002d\u002dtest-reporter=./.tiller/local/verify-LSwnkP/reporter.mjs \u002d\u002dtest-reporter-destination=.tiller/local/verify-LSwnkP/report.jsonl test/git-hotpath-perf.test.mjs","exitCode":0,"tree":"5e1921d471f5d3ec97a9e34cfa2213e9a25b15838e9be06032cc86bd73b72612","commit":"2a86a7ec8e768770ee5853a4249265f6ac3985f1"} -->
- 条件：AC-6
- 测试：test/git-hotpath-perf.test.mjs::CASE-373 pr 与 branch-cleanup 消除重复串行 git 且 cli.ts 按子命令懒加载
- 用例：CASE-373
- 结果：passed
- 来源：executed
- 核实：已核实
- 日志：.tiller/local/20261129-git-hotpath-perf/logs/run-11.log
- 提交：2a86a7ec8e76
- 时间：2026-11-29T03:51:56.245Z

### run-7
<!-- tiller-verify:v1 {"command":"node '\u002d\u002dtest-name-pattern=^CASE-374 测试辅助层通过常驻单子进程 CLI 桥与夹具模板复用加速且保持隔离$' \u002d\u002dtest-reporter=./.tiller/local/verify-NUYCbh/reporter.mjs \u002d\u002dtest-reporter-destination=.tiller/local/verify-NUYCbh/report.jsonl test/git-hotpath-perf.test.mjs","exitCode":0,"tree":"5e1921d471f5d3ec97a9e34cfa2213e9a25b15838e9be06032cc86bd73b72612","commit":"2a86a7ec8e768770ee5853a4249265f6ac3985f1"} -->
- 条件：AC-7
- 测试：test/git-hotpath-perf.test.mjs::CASE-374 测试辅助层通过常驻单子进程 CLI 桥与夹具模板复用加速且保持隔离
- 用例：CASE-374
- 结果：passed
- 来源：executed
- 核实：已核实
- 日志：.tiller/local/20261129-git-hotpath-perf/logs/run-12.log
- 提交：2a86a7ec8e76
- 时间：2026-11-29T03:52:09.018Z

### run-8
<!-- tiller-verify:v1 {"command":"node '\u002d\u002dtest-name-pattern=^CASE-375 全阶段纯串行热路径与测试层优化在默认并发度下无回归通过$' \u002d\u002dtest-reporter=./.tiller/local/verify-VFli6P/reporter.mjs \u002d\u002dtest-reporter-destination=.tiller/local/verify-VFli6P/report.jsonl test/git-hotpath-perf.test.mjs","exitCode":0,"tree":"5e1921d471f5d3ec97a9e34cfa2213e9a25b15838e9be06032cc86bd73b72612","commit":"2a86a7ec8e768770ee5853a4249265f6ac3985f1"} -->
- 条件：AC-8
- 测试：test/git-hotpath-perf.test.mjs::CASE-375 全阶段纯串行热路径与测试层优化在默认并发度下无回归通过
- 用例：CASE-375
- 结果：passed
- 来源：executed
- 核实：已核实
- 日志：.tiller/local/20261129-git-hotpath-perf/logs/run-13.log
- 提交：2a86a7ec8e76
- 时间：2026-11-29T03:52:21.703Z

## 自检

交付前运行 check；验收后运行 accept。
