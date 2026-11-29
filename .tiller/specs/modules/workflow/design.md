# 工作推进设计

## 1. 任务模型

唯一任务文件为 `.tiller/task/<id>/task.md`，包含标题、一行 `tiller-task:v1` 元信息和可读区段。元信息保存 id、类型、规模、创建时间、Git 基线、范围、可选规划归属、分支描述、标题摘要、需求文件来源和结构化格式标记；新任务不把开工前改动摘要写入标记，而写入已被忽略的 `.tiller/local/<id>/pre-existing.json`。开工前摘要只读取该任务本机旁路，写回只序列化共享元信息。需求、AC、设计、确认、验证、评审、自检从 Markdown 区段读取；元信息与区段都受格式校验。

## 2. 状态与确认

`confirm` 计算对象摘要：

- requirements：类型、规模、范围、需求正文和 AC；
- design：需求摘要和设计正文；
- acceptance：需求、设计、AC 验证结果、提交和代码树。

正文变化导致对应摘要变化，`check` 将需求或设计确认独立标为失效。设计摘要先把 CRLF/孤立 CR 归一为 LF 再做既有首尾空白处理，交付摘要复用同一设计摘要，因此换行风格不会触发失效；其他正文字符变化仍会。确认记录保存确认部分、确认人、时间、提交、摘要和可选原话；人读段渲染为部分、确认人、时间、短提交、原话表，完整对象字段放入单行 `tiller-confirm:v1` 旁路。确认只从旁路解析，缺失或损坏即未确认。确认人优先用 `--by`，否则读取 Git `user.name`。验收前必须已通过技术自检。

新任务把结构化需求写在 `### 使用场景`、`### 目标`、`### 业务范围`、`### 关键行为`、`### 异常与边界`、`### 验收条件`；业务范围不列交付路径，路径只保存在元信息范围中。standard 设计写在 `### 方案`、`### 失败处理`、`### 取舍`、`### 影响与风险`、`### 验证入口`。章节注释强调业务约束与关键方案，不复制规格全文、不展开长命令菜谱。确认按可读行过滤空标题、注释和占位；历史任务没有格式标记时使用纯文本需求、顶层 AC 和历史“范围”章节。确认只按当前旁路生效。

任务阶段在读取时按事实重新推导，优先级为最近关闭/放弃、有效需求确认、有效设计确认（standard）、当前验证、最后一次重开后的有效验收。回退时返回当前阶段与原因；`resume` 列表和 `plan status` 复用同一函数，避免多处状态漂移。

## 3. 验证

`start <task-id>` 必须带 `--title`、目标正文和至少一个 `--criterion "AC-N=<验收条件>"`；需求正文来自 `--requirement` 或工程内相对路径 `--requirement-file`。standard 任务必须至少声明一个 `--target`，small 缺省范围为 `.`。`confirm` 的确认人优先取 `--by`，原话 `--quote` 可选。`verify` 接受 `--test` 或 `--case`；`--case` 先扫描覆盖该用例的全部测试，再逐个通过 `src/test-output.ts` 的适配器构造精确匹配的 node:test 命令，并将自带报告器写入私有临时目录。退出码与私有报告共同决定 passed/failed，stdout/stderr 只进日志。报告按文件与完整名称路径精确匹配恰好一个测试，且结果为通过、无失败事件才标记 verified；仅引用文件时要求全部通过。报告缺失/损坏、0/多个匹配、失败或跳过均为 unverified，由 `check` 阻断。`verify.prepare` 先于测试执行，失败即验证失败；`verify.runner` 选择已注册适配器。测试路径先匹配已登记仓库，命中仓库的 `verify` 按字段覆盖根配置，准备命令和测试进程的工作目录都是该仓库根。工作区里不能唯一匹配时直接失败；当前工程没有仓库时使用根配置。`junit-maven` 使用 `mvn -Dsurefire.reportsDirectory=<私有目录> -Dtest=<类名[#方法]> test`，`junit-gradle` 使用 `gradle -Dtiller.junit.reports=<私有目录> --init-script <私有目录>/junit-gradle.init.gradle test --tests <类名[.方法]>`。两者都只解析私有目录里的 JUnit XML，不内嵌 JVM，也不按扩展名选择运行器。`task.md` 的每条 run 只写条件、测试、用例、结果、来源、核实、理由/失败先行、日志、短提交和时间；完整 command、exitCode、tree 与全量 commit 放入紧邻标题的单行 `<!-- tiller-verify:v1 {...} -->`。每条运行只从当前旁路读取完整证据，旁路缺失或损坏即未核实。日志保留完整显示命令、起止和退出码；check/accept 继续使用解析后的原字段。

外部报告使用 `--reported --command --result --reason`，理由必填并标记 `not-run`；`check`/`accept` 默认阻断，只有 `--allow-reported` 放行，`pr` 在验证结果中标明未执行及理由。bugfix 的 `--expect-fail` 在任务基线提交的临时 Git 工作树运行当前测试文件，要求具名测试失败并记录基线提交；`check` 还要求当前代码存在同一测试的已核实通过记录。工作树在成功或异常时都清理。

## 4. 检查

`check` 从任务记录和文件系统重建状态：

- 需求/设计确认是否仍绑定当前对象；
- 每条 AC 是否有最新通过、存在且未过期的测试；
- 执行记录是否已核实，外部报告是否有理由并经显式放行，bugfix 是否具备失败先行和当前通过；
- AC 是否映射到带完整测试设计的用例，验证阶段每个用例是否至少有一个引用它的当前通过测试；
- 用例 `criteria` 是否回指当前 AC 或在本任务修改，用例库结构与模块/场景引用是否有效；
- Git 范围内的越界、未提交改动、删除/跳过/弱化测试；
- standard 设计字段、decisions 有效条目和本任务涉及模块设计是否过薄，分支名是否包含任务编号，需求“业务范围·做”是否混入交付路径；
- 记录中的密钥和本机路径。

结果分为阻塞项、提示、逐项覆盖和可写入 `task.md` 的自检清单。`accept` 复用同一检查，防止技术未就绪时写入验收。终态任务写回自检时只保留短复核指引，不复制回归和回写提示；`check` 返回值仍保留完整提示。已验收 close 不写共享记录，因此不重写自检。

## 5. 关闭与恢复

`close --reason` 只接受当前阶段为已验收的任务；它按任务默认 worktree 清理流程删除本机检出与 `.tiller/local/<id>/`，再默认删除本地与远端任务分支；`--keep-branch` 保留分支，删除失败只记 warning。它不调用 `writeTask`，共享 `task.md` 内容、摘要和修改时间保持不变，返回阶段仍为已验收并标明本机清理完成。未验收或已验收未合入任务必须显式 `close --reason ... --abandon`；abandon 不写“关闭”区段或提交，只清理 worktree、任务目录与分支，清理后记录不存在属预期，不提示 reopen。`reopen --reason` 对仍可读取的已放弃或历史已关闭任务追加恢复事件，也允许从已验收任务显式重开；验收、确认和验证仍按原摘要判断，阶段从最后一次恢复之后的事实重新计算。终态任务上的 `confirm`、`verify`、`accept` 直接阻塞。

## 6. 交付草稿与真实 PR/MR

`commitTypeForTaskType` 将任务类型映射到限定提交类型；`taskCommits` 读取 `base..HEAD` 的非合并主题。`branchNameIssue` 校验 `类型/任务编号[-描述]` 及任务编号前缀；`currentBranch` 在 main/master、detached HEAD 或无 Git 时跳过。`suggestedBranchNameFor` 在规范化 slug 已是任务编号本身或 `-<slug>` 后缀时不再追加。

提交主题固定为 `类型(模块): 中文摘要`，类型限 `feat/fix/docs/refactor/test/chore`，模块取规格模块名；PR/MR 标题沿用该格式并在末尾加 `[任务编号]`。格式问题只提示，不阻断技术自检。

`draftPullRequest` 复用 `inspectFlow` 的 AC 覆盖状态，从任务范围的模块路径、“涉及模块”声明以及用例需求/测试引用按声明顺序推导模块，标题取首个主模块，无模块时省略括号。标题摘要依次取 `pr --summary`、任务元数据 `summary`、任务基线后最早的规范 feat/fix 提交摘要和任务标题。提交读取保持正序，正文生成器只接受五个固定二级标题；关联任务输出纯文本路径，验证结果以每条 AC 的摘要行加普通嵌套记录呈现，不使用编号圆点。Markdown 在标题后单列建议分支，JSON 同时返回 `body`、`branch` 和提交列表。分支描述依次读取 `pr --slug`、任务元数据 `slug`、当前分支匹配描述，并统一规范化为小写字母、数字和连字符。草稿生成本身保持本地、文案对 PR/MR 中性。

`draftPullRequest` 在生成草稿前先复用 `inspectFlow` 的 acceptance 状态；没有有效交付验收时以 `PR_NOT_ACCEPTED` 失败，并提示先 `accept`、提交任务记录再 `pr`。随后读取相对 HEAD 的 tracked 与 untracked 路径，命中本任务 `.tiller/task/<id>/` 或任务 scope 覆盖的 `.tiller/cases/`、`.tiller/specs/` 时以 `PR_TASK_RECORDS_DIRTY` 失败并列出工程相对路径；其他任务目录不在门禁范围，tiller 不自动提交。无 Git 或 Git 工作树不可读时跳过记录门禁，并在草稿 warnings 中保留提示；验收门禁仍生效。

`pullRequestFlow` 默认在草稿后解析项目元信息与平台 token，调用既有 `pushBranch` 和 `createPullRequest`/`createMergeRequest` 创建真实 PR/MR，JSON 返回 `url`、`number`、`platform` 与推送结果；缺 token 以中文 `PR_TOKEN_MISSING` 失败，创建接口返回 422 时以 `PR_ALREADY_EXISTS` 提示核对既有 PR/MR。`--draft-only` 在草稿处返回，不解析远端、不联网。`pr`/`merge` 从任务 worktree 进入时由 `resolveTaskCheckout` 同时解析主仓与任务读取根：任务记录、阶段、验收门禁与未提交记录检查优先使用当前任务检出，提交摘要与记录门禁使用该检出的 Git 状态；推送、平台 API 和元信息仍用主仓。任务 worktree 缺少记录时保持 `TASK_NOT_FOUND`，不静默回退 primary 副本。

推送传输与平台能力分开：`pushBranch` 对 GitHub/GitLab 都先执行 tokenized HTTPS `git push`，GitHub 只在 git 失败时回退 Git Data API；PR/MR 创建、合并状态读取和 squash merge 仍走 REST API。初始化在 `src/`、`test/` 缺失或为空时都写入对应 `.gitkeep`。`check` 对以稳定 specs 的 `--requirement-file` 为实现来源且未改 specs/context 的代码任务不输出泛化回写提示；PR 记录门禁同时检查当前任务检出与 primary 的残留副本。重复 `accept` 忽略旧验收提交的评估上下文，按当前工作区重新核实。

## 7. 范围与恢复

范围是工程相对路径集合；默认 `.`。排除任务自己的记录、`.tiller/local/`、`.git/` 和依赖目录。无 Git 时跳过依赖提交差分的检查，但保留文件级代码树摘要。写入使用统一事务，失败可用 `recover`。

## 8. 评审与发布

评审段由 `reviewFlow` 读写：固定 checklist 保存评审人和时间，每个 `REV-NNN` 保存发现文本、阻塞标记、记录人、状态及解决人/时间。`checkFlow` 把未解决阻塞项加入阻塞列表；`acceptFlow` 复用同一检查，故不会在阻塞未清除时写入验收。`--resolve` 只改变发现状态，不删除历史。

`releaseChecklist` 与 `flow` 解耦，只接收任务 id、验收状态、验收提交和范围，返回 `pass|fail|na` 项与失败摘要。`releaseFlow` 从任务阶段和最新 acceptance 组装输入；`checkFlow` 也调用该函数返回清单，但不并入 `issues`。发布项读取 `inspectProject`、`planUpgrade`、README、`package.json` 和任务范围内的 Git 工作树。

## 9. 验收提交检查

`evaluationContext` 查找最后一次 reopen 之后、对象摘要仍有效的最新 acceptance：提交可读时，用 `git ls-tree`/`git show` 重建范围内树摘要，并把该提交传给测试存在性、范围 diff 和测试弱化检查；不可读时回退当前工作区并给出提示。未验收或验收对象失效的任务不设置端点，继续使用工作区/HEAD 和未提交改动检查。钉住提交只改变检查时点，不跳过已记录的核实状态、外部报告理由或 bugfix 证据判断。

## 10. 任务 worktree

`src/task-worktrees.ts` 统一生成任务分支与布局。每个任务使用 `.tiller/local/<id>/` 作为本机根，检出容器为 `worktrees/`；project 的检出就是该容器，workspace 先建 `management`，再按 `project.json.repositories[].path` 建 `repositories/<id>`。每个源仓必须是自身 Git 工作副本根且有提交，分支复用 `commitTypeForTaskType`、`suggestedBranchNameFor`，任务编号已含同一描述时不双拼；已有同名分支时直接检出，否则从该仓 HEAD 新建。worktree 路径始终只使用任务编号。

建树前先校验任务容器、全部源仓和目标路径，任何一步失败都强制移除本次已建树，并清理本次产生的 worktree 容器、清单和开工前旁路；未知的本机文件保留，空任务目录一并移除，task.md 不落盘。成功后把相对路径与本机清单 `.tiller/local/<id>/worktrees.json` 写入；清单缺失或损坏时 close 按当前 project/workspace 约定布局回退。所有目标都经安全路径校验并限制在当前任务 worktree 容器内。

已验收 close 不写共享关闭事实，也不把 `.tiller/task/<id>/` 复制到 primary；清理前先验证主检出跟踪记录与当前任务记录一致、任务分支已进入默认历史，或平台 API 确认同分支 PR/MR 已合入。证明不足时以 `CLOSE_MERGE_PROOF_MISSING` 拒绝拆树、删本地目录与分支。证明有效后按清单或当前约定布局执行 `git worktree remove --force` 与 prune。abandon 不要求合入证明，也不写共享放弃事实或提交；它只清理 worktree、任务目录与分支，清理后没有可读取记录属预期，不提示 reopen。路径已缺失记入 `missingWorktrees` 并继续。Git 移除失败时仅对该受管目录强制删除并返回 warning；随后删除整棵 `.tiller/local/<id>/`（含 logs 与旁路）。`closeFlow` 经 `resolveTaskCheckout` 从任务 worktree 取得主仓与任务读取根：任务读取使用当前任务检出，worktree 清理与 `cleanupTaskBranches` 继续使用主仓，在管理仓与各业务仓删除同名本地分支并优先通过平台 API 删除远端；远端 404/422/已不存在视为已清理且不产生 warning，无 token、平台解析失败、其它远端 API 失败或当前分支无法安全切换只汇总 warning，不回滚本机清理。`--keep-branch` 跳过整段分支删除。正常 close 后只有 primary 仍可读取跟踪任务记录时，返回的 `next` 才提示 `reopen`。合入后的历史靠默认分支快进/pull 取得已跟踪记录。重复 close 对缺失 worktree、local 与分支保持幂等。清理失败不阻断本机清理结果，其他任务路径不动。所有本机路径保持工程相对形式，不写入共享 task.md。

`cleanupTaskWorktrees` 在拆树前探测主检出 `.tiller/local/<id>/logs` 与每个现存任务检出内的同编号日志目录。拆除与整棵本机目录删除完成后，若探测到过日志且这些路径均已不存在，则 `logsRemoved=true`；没有探测到日志或仍有日志残留时保持 false。字段语义是“清理后日志已不存在”，不要求主检出日志目录被单独作为一步删除。

`project-root.ts` 的 `resolveTaskCheckout(input, id)` 是任务根、`--path` 与 cwd 的唯一解析入口。它先由 `resolveProjectRoot` 找主仓，再识别输入是否落在当前 `.tiller/local/<id>/worktrees/` 容器或清单登记的任务检出；命中时优先按包含 `.tiller/project.json` 的统一管理仓 worktree 作为 `taskRoot`，即使主仓也有同名 `task.md` 或业务仓存在残留任务目录也不误判；清单缺失时从 `worktrees/` 容器及其业务仓子路径回退定位 `worktrees/management`。`case add`、`confirm`、`verify`、`check`、`accept`、`review`、`release`、`reopen`、`resume <id>`、`attach` 与 `pr` 读任务侧均使用该入口，不再各自 `path.resolve(rootInput)` 猜任务根。任务 worktree 缺少记录时仍返回该管理仓任务根，由 `readTask` 报 `TASK_NOT_FOUND`；显式 `--path primary` 才读取主仓副本。`writeTaskState` 仅刷新当前检出、管理仓 worktree 及已存在副本的 primary，不在 `taskRoot` 非 primary 时写回 primary，也不向业务仓 worktree 同步；`start` 只向统一管理仓 worktree 写入 `task.md` 与 `state.json`，不在 primary 留种子也不复制到业务仓。`confirm`/`accept` 写入确认后自动提交本任务 `.tiller/task/<id>/`。

## 11. 初始化基线门禁

`startFlow` 在读任务记录前调用 `assertInitBaselineReady`。无 `initBaseline` 视为存量工程并放行；有基线时先执行 `git merge-base --is-ancestor <commit> HEAD`，再读取本机 expected head、open PR/MR 并校验同一 `commit` 的 local merged marker。两者失败后解析平台与 token，按 `branch` 查询已合入 GitHub PR/GitLab MR 并要求 `head.sha === expectedHead`；命中则只写入包含 expected head 的 local merged marker 并放行。没有 expected head 时保持 pending，不按初始化编号或标题回退，因此 fresh clone 的 squash 基线需要祖先判定或恢复本机证明。证明不读取 Git tag 或 `headRef`，也不依赖 tracked `status`。无 token、平台解析/API 失败、head 不一致或无已合入记录仍返回 `INIT_BASELINE_PENDING` 并提示合入或 `--skip-init-gate`；跳过选项只属于 `start`，进入时写入 warning。

`initBaselineId` 识别 `<YYYYMMDD>-tiller-init`。`closeFlow` 对此类 id 不读取任务记录、不要求验收，也不允许 `--abandon`；复用 `cleanupTaskWorktrees` 清理该 id 的 worktree、日志与 local，再删除本地与远端 `chore/tiller-init`（`--keep-branch` 保留），保持其他任务目录不变。

## 12. 过程卫生自检

`src/doctor.ts` 的 `doctorFlow` 先解析主工程根，再返回 `ready`、分支、逐项 `checks`、issues/warnings 与汇总。`init-baseline` 按 local marker、祖先或平台 tip/PR 证明检查初始化基线，不读取 tag、`headRef` 或 tracked `status`；`default-specs` 在当前为 main/master 时检查 `.tiller/specs` 的工作区脏改与相对 `origin/<branch>` 的未合入改动；`task-branches` 找出未挂载 worktree 的残留任务分支。进行中任务从 `git worktree list` 的 active 任务分支和 worktree 内的 `.tiller/task/<id>/task.md` 发现，`ac-coverage` 从 worktree 读取任务并复用任务阶段与 `inspectFlow`，`data-model` 扫描 primary 与这些 worktree 记录中的历史 `LIB-*` 与“验收条件（稳定）”标题；active 任务分支找不到记录时 fail，不按 primary 缺少任务目录跳过。fail 项使 CLI 退出码为 1，warn 项只报告。

## 13. 狗粮路径卫生

`startFlow` 在 `applyChanges` 将 `.tiller/task/<id>/task.md` 与 `state.json` 写入管理仓 worktree（`managementWorktreePath`），写入或镜像脏改动失败时先拆本次 worktree，再 best-effort 清理任务目录并保留原始错误。`writeTaskState` 通过 `taskManagementWorktreePath` 仅向管理仓 worktree（及已存在副本的 primary）传播状态更新，绝不向业务仓 worktree 写入，避免污染业务仓或为“仅 worktree 记录”场景制造主树副本。

`init-baseline.ts` 提供 `proveInitBaselineMerged`，统一 expected head、local marker、祖先与平台已合入 PR/MR 的证明；start、doctor、status 与 close init-id 共用，close 在任何清理前先经该证明。init 基线成功写入 worktree 并提交后，`createInitBaseline` 对本次 changes 中除 `.tiller/project.json` 外、主树仍未跟踪且字节匹配 after 的受管路径精确删除，不用 `git clean`；内容被用户改写或已跟踪时保留。`skeletonChanges` 在 `src/`、`test/` 已存在且为空时向同一事务追加对应 `.gitkeep`，文件事务仅额外放行这两个固定目录标记。

`deleteRemoteBranch` 对 404、422 与 does not exist/not found 语义返回 `deleted: true`，`branch-cleanup` 因而计入 `remoteDeleted` 且不生成 warning。`cli.ts` 的 `prOutputFormat` 选择输出形态：显式 `--json` 或 stdout 非 TTY 使用稳定 JSON，TTY 保持 Markdown；draft-only 从工程元信息返回 platform，不解析远端或联网。

## 14. 合入后不变式、短目标骨架与 PATH 入口

`closeFlow` 与 `mergeFlow` 的自动 close 只清理任务 worktree、本机目录和任务分支，不向 primary 复制 `.tiller/task/<id>/`。合入后的共享记录由远端默认分支的已跟踪提交快进获得。回归测试同时验证 primary 无任务残留、`git status` 工作区干净，以及 `git merge --ff-only` 可完成；平台 API 合入与手动 close 两条收尾路径共用这一不变式。

无 `--requirement-file` 时，`renderStructuredRequirement` 用短目标生成可确认骨架：使用场景记录目标，目标写明短目标，业务范围写本次做/不做/假设，关键行为逐条列出 AC，异常与边界写失败和未完成边界。`--requirement-file` 的结构化正文仍优先，不注入短目标骨架。主路径文档和 package smoke 直接调用 PATH、`npx` 或安装包的 tiller。`commitSubjectIssue` 对 `specs`、`workflow`、`standards`、`initialization`、`verification` 等约定 scope 跳过模块存在性提示，其它未知模块仍报错。

## 15. 初始化预检、显式 apply 与验证摘要

init 在创建目标目录、分支、worktree 或提交前先确认 PATH 上可执行 `git`，再对已有 Git HEAD 完成 origin、平台 token 与远端活性预检；Git 缺失时只返回安装与 PATH 自检指引，活性检查使用有限超时、禁交互的只读 `git ls-remote`（HTTPS 不落日志认证，SSH 批处理），失败只返回对应设置指引。`init --apply` 是显式自动交付：默认 init 成功开出 PR/MR 后依次 squash、证明、close 与 primary 默认分支快进，任一步失败返回该步和续跑命令，不假报完成。不带旗标仍保持 pending，等待人工合入。

`verify`、`check`、acceptance 提交复查和 `preExisting` 使用同一 Git 归一化内容摘要：文本 CRLF 与 LF 等价，二进制按 Git 形态保留原字节，符号链接按链接目标处理。摘要对齐工作区 blob 规则而不改用户换行配置或工作区文件，避免 Windows 检出仅因换行误报验证过期。

## 16. 规格溢出门禁

`flow.ts` 的 `referencedSpecPaths` 合并任务 `requirementFile` 与正文“需求来源”标注的 `.tiller/specs/*.md` 路径，避免把普通正文里顺带提到的路径误当验收来源；`specMountIssues` 读取这些文件，只解析行首 `- AC-n: …`，再按同一 `AC-n` 与规范化正文比对 `task.criteria`。缺失路径、未挂载 AC、正文差异和设计中不存在的 AC 引用都形成 `SPEC_OVERFLOW`。

`confirmFlow` 在写入 requirements/design/acceptance 确认前运行该检查并直接失败；`evaluateFlow` 在未命中有效 acceptance 时把同一结果加入 check/accept 阻塞项，已验收任务按 acceptance 证据复核并跳过追溯失败。错误文案列出引用路径，要求先回写 specs（必要时 cases/rules）、提交后由确认人重新确认，不自动修改全局文件。判定保持机械边界：只认路径与 AC-n 正文，需要语义解释的新增约束仍由确认人复核。

## 17. 全局规格与模块设计同步强门禁

详细设计见 [spec-sync-gate-design.md](spec-sync-gate-design.md)。在 `TaskState` 增加可选 `specSync`（`requirements`/`design` 各自记录 `{ exempt: true, reason }`，未设置时不改变历史确认哈希），由 `start` 提示不阻断，在 `confirm`/`check`/`accept` 统一执行三项机械门禁：① 4 类代码任务须挂载稳定 specs 或显式需求豁免（`SPEC_SYNC_REQUIRED`）；② 模块专题 specs 须在同模块主 `requirements.md` 挂链（`SPEC_TOPIC_UNLINKED`）；③ `standard` 代码任务须同步更新对应模块主 `design.md`（非空壳且相对基线有变更）或显式设计豁免（`DESIGN_SYNC_REQUIRED`）。`check` 保持严格只读并修复 `--requirement-file` 跳过未回写提示的盲区，已验收历史任务不追溯阻断。

## 专题设计索引

以下专题设计归属工作流模块，按文件名排序，补充各专项方案细节：

- [父 shell cwd 下的 abandon 可重试与流程卫生设计](abandon-parent-cwd-pack-design.md)
- [任务执行耗时、人工基线与效能统计设计](ai-efficiency-metrics-design.md)
- [初始化 worktree 落盘与 verify 基线卫生设计要点](soft-friction2-init-verify-design.md)
- [代码任务全局规格与模块设计同步强门禁设计](spec-sync-gate-design.md)
- [Surefire 默认报告与 abandon 只清本机设计](surefire-abandon-design.md)
- [任务状态文件、类型环节矩阵与统计命令设计](task-state-stats-design.md)
- [Windows 与 fresh clone 初始化卫生设计](windows-fresh-hygiene-design.md)
- [Windows 孤立 CR 与 Maven 启动残余硬化设计](windows-residual-hardening-design.md)
