# workspace 模式任务记录仅落管理仓 worktree

## 使用场景

在 `workspace` 多仓库模式下，项目由一个统一管理仓（`management`）集中承载 `.tiller/` 工程资料与任务记录，各业务仓（`repositories/...`）只存放业务代码。开发或执行任务命令时，不应把 `.tiller/task/<id>/task.md` 或 `state.json` 复制到业务仓 worktree，避免污染业务仓工作树并防止任务根解析误落到业务仓。

## 目标

- `workspace` 模式下任务记录（`task.md` 与 `state.json`）的唯一工作树真源固定为管理仓 worktree（`management`），`start` 不再向任何业务仓 worktree 复制任务记录。
- 后续状态更新（`confirm`、`verify`、`review`、`accept`、`reopen` 等）仅刷新管理仓 worktree（及已存在副本的 primary），绝不向业务仓 worktree 写入或镜像 `state.json`。
- 从任意业务仓 worktree 目录（或子目录）执行任务命令时，稳定解析回统一管理仓 worktree，即使业务仓内存在残留 `.tiller/task/<id>/` 文件也不误判。

## 业务范围

- 做：修正 `workspace` 多仓库模式的任务记录落盘、状态刷新与任务根解析逻辑，使任务记录仅由统一管理仓 worktree 维护，并同步更新规格、全局用例与回归测试。
- 不做：改变 `project` 单仓库 worktree 布局、改变 `worktrees.json` 清单结构与 `close` 拆树/删分支语义，或修改包版本号与资源契约（保持 `0.5.0`）。
- 假设：`worktrees.json` 继续登记管理仓与各已登记业务仓 worktree 路径，用于多仓隔离开发、目录反查及关闭时统一拆树清理。

## 关键行为

- **单点落盘**：`workspace` 模式执行 `tiller start` 时，仅在管理仓 worktree 创建 `.tiller/task/<id>/task.md` 与 `state.json`；业务仓 worktree 仅创建并检出同名任务分支，不生成 `.tiller/task/<id>/` 目录或文件，保持工作区干净。
- **单点状态刷新**：`writeTaskState` 仅刷新当前检出、管理仓 worktree 以及已存在该记录的 primary，不再遍历并同步到业务仓 worktree。
- **稳定任务根解析**：在 `workspace` 模式的任意业务仓 worktree（含子目录）执行任务命令时，`resolveTaskCheckout` 优先按包含 `.tiller/project.json` 的管理仓 worktree 解析 `taskRoot`，不因业务仓存在残留 `.tiller/task/<id>/` 文件而误将业务仓当作任务根。

## 异常与边界

- `project` 模式只有单一任务 worktree，行为保持不变。
- `worktrees.json` 缺失或损坏时，从 `worktrees/` 容器及其子目录（含业务仓子路径）回退查找管理仓 worktree 仍可定位到 `worktrees/management`。
- `close` 与 `close --abandon` 继续按 `worktrees.json`（或约定布局兜底）拆除管理仓与全部业务仓 worktree 并清理分支与本机目录。

## 验收条件

- AC-1: workspace 模式执行 tiller start 后，仅在管理仓工作树（management）创建 .tiller/task/<id>/task.md 与 state.json，不得向任何已登记业务仓工作树复制任务记录，业务仓工作树保持干净
- AC-2: 后续 confirm、verify、review、accept、reopen 等状态写入只刷新管理仓工作树（及已存在副本的 primary），不得向业务仓工作树写入或同步 state.json
- AC-3: 在 workspace 模式的任意业务仓工作树目录内执行任务命令时，resolveTaskCheckout 稳定解析到统一管理仓工作树（即使业务仓存在残留 .tiller/task/<id>/ 文件），且同步更新相关规格、全局用例与回归测试并全部通过
