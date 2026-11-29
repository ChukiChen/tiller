# tiller 使用指引

用 PATH 中的 `tiller --help` 或 `tiller resume`；编号用 `YYYYMMDD-` 前缀（如 `20261023-fix`），缺日期提示。

## 默认工作流

```sh
tiller start <id> --title "修复退出码" --summary "失败命令返回非零" \
  --requirement "失败时返回非零" --criterion "AC-1=失败命令返回非零" --size small --target src
tiller confirm <id> requirements
tiller case add <id> --module cli --kind interface --title "失败" --expected "返回 2" --spec <specs.md>
tiller verify <id> --criterion AC-1 --case CASE-001
tiller review <id> [--blocking ...] [--resolve REV-NNN ...]
tiller release <id>
tiller check <id>
tiller accept <id> [--by "验收人"]
tiller pr <id>
tiller merge <id>
tiller close <id> --reason "已合入"
tiller stats [--type ...] [--size ...] [--stage ...] [--since/--until]
tiller doctor
```

`start` 生成需求，standard 另生成设计，落 `.tiller/local/<id>/worktrees/`。完整需求/AC-n 用 `--requirement-file`（限 `.tiller/specs/`），有 AC 可省略 `--criterion`，路径作用域用 AC-n。代码任务须挂 specs（专题回链主 `requirements.md`）或 `--no-spec-change --spec-reason`；standard 另检主 `design.md` 或 `--no-design-sync --design-reason`；验收点变更先回写 specs，否则阻断。`--quote` 可选，`--by` 默认取 `git config user.name`。`init` → 初始化 PR/MR → 人工合入 → `start`；pending 基线须匹配 expected tip 与 merged PR/MR（`--skip-init-gate` 例外）。`specs` 经任务 worktree 随任务 PR/MR 合入，禁止默认分支直改/直推。

`review` 阻塞 `check`/`accept`；`release` 与已验收任务钉在验收提交。终止用 `close --abandon`（只清本机）；历史可 `reopen`。cwd 在任务树内拒并留 `.tiller/local/<id>/recovery/`。`standard` 先设计确认再 `verify`（`VERIFY_BEFORE_DESIGN`），错序用 `verify --clear-premature`；确认后未提交阻断 `accept`。

accept 须在 pr 前；`confirm`/`accept` 自动提交本任务记录，`PR_NOT_ACCEPTED`/`PR_TASK_RECORDS_DIRTY` 阻断；改码须重 verify。`pr <id>` 默认 push 并经 GitHub/GitLab REST API 建真实 PR/MR，`--draft-only` 仅草稿。`merge <id>` 经 REST API squash 后 close；合入即交付完成。merge/close 默认删本地与远端分支，`--keep-branch` 保留，删除失败给 warning，422 视已清理。网页合入手动 close，只清 `.tiller/local/<id>/` 与分支，收尾不改 `task.md`/`state.json`。

`doctor [path]` 查基线、默认分支 specs 脏改、残留分支与 AC 缺口。`check` 只读核验，提示过薄设计、空壳 decisions/模块设计、分支未包含任务编号与业务范围·做交付路径给 warning；`stats` 汇总分布与健康度。

## 验证

`verify` 只声明测试，由 tiller 执行并读私有临时报告（stdout/stderr 不判定），报告缺失/损坏、匹配不为 1、失败或跳过均不核实。日志含命令、起止、退出码，写 `.tiller/local/<id>/logs/run-<N>.log`（`--verbose`），结果记 `state.json`；`verify.prepare` 失败即止；`verify.runner` 支持 `node-test`/`junit-maven`/`junit-gradle`/`pytest`（junit 生成 Node 适配器骨架）。同 AC/CASE 连败两次按 FLOW-05 停试；`pr` 只列当前有效。外部结论用 `--reported --command ... --result ... --reason`，仅 `--allow-reported` 放行；bugfix 用 `--expect-fail --test` 留基线失败证据。

`pr` 标题摘要优先取 `pr --summary`，标题 `类型(模块): 中文摘要 [任务编号]`，变更内容按提交时间正序，分支 `类型/任务编号[-描述]`；specs/cases-only 默认模块 `specs`。

## 规划与用例

规划用 `plan start/confirm/status` 与 `plan attach`；用例写 `.tiller/cases/modules/<模块>/` 或 `scenarios/`，`case add --criterion AC-n` 登记 specs AC（历史“无”/`task#AC` 只读）。测试名/注释引用 `CASE-NNN`，覆盖认 `verify` 的 AC→测试→CASE；`--input-file` 缺报 `CASE_INPUT_FILE_NOT_FOUND`。单任务维护 `.tiller/task/<id>/task.md` 与 `state.json`（11 类环节，不兼容旧注释）；不提交全文快照或日志。

## 接入与升级

`init [--platform github|gitlab|both]` 预检 Git、身份、origin 与 token（`--apply` 同路径），成功只写 init worktree/PR/MR，primary 无残留。`.tiller/local/<init-id>/` 记 expected tip，合入由祖先或平台 API 确认 merged PR/MR，effective 经 local marker 与 CLI 输出；`merge <init-id>` 写 marker 并清理，网页合入 `close <init-id>`。平台在初始化时选定，之后不能通过 CLI 切换；需手动修改 `.tiller/project.json` 并补齐对应模板；主路径用 PATH 中的 `tiller`。`upgrade --adopt` 刷新未改项；兼容当前及上一资源契约。
