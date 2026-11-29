# Git 子进程热路径纯串行优化

## 稳定行为与约束

1. **纯串行降调用次数**：`tiller` 核心流程通过批量 Git 协议与单次命令内只读快照消除 O(N)、O(AC×Case) 与重复的 Git 子进程调用，不引入跨命令持久化缓存，也不在命令内部用 `Promise.all` 并发拉起多个 `git` 子进程。
2. **`treeDigest` O(1) 摘要**：Git 工作树通过单次 `git ls-files -s -z` 读取索引 blob OID，结合工作区状态识别脏文件、未跟踪文件、删除文件与冲突文件，仅对工作区变动的普通文件以单次 `git hash-object --stdin-paths` 批量计算（异常路径或批量失败回退逐文件 `fileDigest`；符号链接按目标字节归一化）。非 Git 目录直接走 `walkFiles` 与纯 Node `contentDigest`，不逐文件拉起失败的 `git`。
3. **命令级只读 Git 快照**：单次 `evaluateFlow()` 内通过一次 `git --no-optional-locks status --porcelain=v2 --branch -z -uall`、一次 `git ls-files -s -z` 与一次 `git diff --name-status -z <base>` 供给 `treeDigest`、`processHygieneIssues`、`changedFiles`、`weakensTests`、`caseChangedSinceBase`、`scopedWorkingChanges` 与 `releaseChecklist`；`HEAD === base` 时跳过 `git log`；改动测试与用例文件的基线内容按路径去重并以单次 `git cat-file --batch` 批量读取。
4. **单次验收自检与入口快路径**：`acceptFlow()` 在单次工程锁内仅执行一次完整自检；`resolveProjectRoot()` 对标准主检出和标准 linked worktree 直接通过 `.git` 目录或 `gitdir:` 文件定位，异常布局自动回退 `git`；`assertRepository()`、`readGitIdentity()`、`startFlow()` 与 `cleanupTaskWorktrees()` 合并或去重重复的 `rev-parse`、`config`、`changedFiles` 与 `worktree prune`。
5. **交付热路径与 CLI 懒加载**：`pr.ts`、`branch-cleanup.ts` 消除重复串行 `git` 与无目录残留检查；`cli.ts` 按子命令动态导入对应模块以降低冷启动开销。
6. **测试层去冷启动与夹具模板复用**：保持默认测试并发度与测试隔离，测试辅助层通过常驻单子进程 CLI 桥、进程级只读夹具模板快照、懒启动只读远端服务及精简路径同步消除重复初始化与冷启动开销，不删减或弱化真实子进程契约测试。

## 验收条件

- AC-1: treeDigest 在 Git 工作树以 O(1) 次数批量计算摘要且与旧实现及 treeDigestAtCommit 一致，非 Git 目录零无效 git 调用
- AC-2: caseChangedSinceBase 按相对基线变更剪枝并按文件缓存旧内容，消除 O(AC×Case) 重复 git show
- AC-3: acceptFlow 消除双跑自检，evaluateFlow 与 releaseChecklist 复用单次只读 Git 快照且严格串行
- AC-4: project-root、worktree、startFlow、commitTaskRecords 与 init-baseline 削减重复串行 git 与冗余身份查询并保持边界语义不变
- AC-5: 新增覆盖 AC-1 至 AC-4 的自动化测试与全局用例，lint/typecheck/build 无回归并输出同等 concurrency=2 下的量化提速对比
- AC-6: pr、branch-cleanup 交付链路消除重复串行 git，cli.ts 按子命令动态懒加载降低冷启动耗时
- AC-7: 测试层通过常驻单子进程 CLI 桥与进程级夹具模板复用、懒启动 git-origin 及精简 syncFixturePaths 消除冷启动与重复搭建，保持默认 concurrency=2 且不弱化测试
- AC-8: AC-1 至 AC-8 全套用例与 lint/typecheck/build/check 全部通过，输出原始基线、阶段一与最终同等 concurrency=2 下的完整量化对比且零新增回归
