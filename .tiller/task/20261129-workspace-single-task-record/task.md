# workspace 模式任务记录仅落管理仓 worktree

## 需求

### 使用场景

在 `workspace` 多仓库模式下，项目由统一管理仓（`management`）集中承载 `.tiller/` 资料与任务记录，各业务仓仅维护业务代码。当前 `start` 会把 `.tiller/task/<id>/` 拷贝进所有业务仓 worktree，后续状态写操作也会向其同步，既污染业务仓工作树，又可能干扰任务根解析。

### 目标

需求来源：`.tiller/specs/modules/workflow/workspace-single-task-record.md`

- `workspace` 模式下任务记录（`task.md` 与 `state.json`）仅落在统一管理仓 worktree，不再向业务仓 worktree 复制。
- 后续状态写入仅刷新管理仓 worktree（及已存在副本的 primary），绝不向业务仓 worktree 写入或同步 `state.json`。
- 在业务仓 worktree 及其子目录执行任务命令时，任务根稳定解析到统一管理仓 worktree。

### 业务范围

- 做：修正 `workspace` 多仓库模式的任务记录落盘、状态刷新与任务根解析逻辑，使任务记录仅由统一管理仓 worktree 维护，并同步相关规格、全局用例与回归测试。
- 不做：改变 `project` 单仓库 worktree 布局、改变 `worktrees.json` 清单结构与 `close` 拆树/删分支语义，或修改包版本号与资源契约（保持 `0.5.0`）。
- 假设与待确认：`worktrees.json` 仍记录管理仓及各业务仓 worktree 路径，用于多仓隔离、目录反查与统一拆树清理。

### 关键行为

- `workspace` 模式执行 `tiller start` 时，仅在管理仓 worktree 创建 `.tiller/task/<id>/task.md` 与 `state.json`，业务仓 worktree 不产生任何任务记录文件且工作区保持干净。
- 后续 `confirm`、`verify`、`review`、`accept`、`reopen` 等状态写操作仅刷新管理仓 worktree（及已存在副本的 primary），不向业务仓 worktree 写入或同步 `state.json`。
- 从任意业务仓 worktree（含子目录）执行任务命令时，`resolveTaskCheckout` 稳定解析到包含 `.tiller/project.json` 的统一管理仓 worktree，即使业务仓存在残留 `.tiller/task/<id>/` 文件也不误判。

### 异常与边界

- `project` 单仓库模式行为保持不变。
- `worktrees.json` 缺失时，从 `worktrees/` 及其业务仓子路径仍可回退定位到 `worktrees/management`。
- `close` / `close --abandon` 继续清理管理仓及全部业务仓 worktree 与同名任务分支。

### 验收条件

- AC-1: workspace 模式执行 tiller start 后，仅在管理仓工作树（management）创建 .tiller/task/<id>/task.md 与 state.json，不得向任何已登记业务仓工作树复制任务记录，业务仓工作树保持干净
- AC-2: 后续 confirm、verify、review、accept、reopen 等状态写入只刷新管理仓工作树（及已存在副本的 primary），不得向业务仓工作树写入或同步 state.json
- AC-3: 在 workspace 模式的任意业务仓工作树目录内执行任务命令时，resolveTaskCheckout 稳定解析到统一管理仓工作树（即使业务仓存在残留 .tiller/task/<id>/ 文件），且同步更新相关规格、全局用例与回归测试并全部通过
