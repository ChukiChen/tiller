# 代码质量优化：Windows 路径修复、公共抽离与 flow 模块拆分

## 使用场景

开发者在 Windows 下运行 `tiller resume` 或 `tiller doctor` 检查存在活跃 worktree 的工程时，路径校验不应因反斜杠失败；调用 GitHub/GitLab API 遇到网络阻塞时命令不应无限挂起；维护者在修改工作流逻辑时，希望公共 Git/错误工具集中管理且核心流程模块边界清晰，避免在 2,600+ 行的单文件中定位与改动。

## 目标

- 修复任务发现与过程自检在 Windows 下的相对路径分隔符问题。
- 为平台 HTTP 请求增加默认超时与可审计错误返回，消除 User-Agent 版本号硬编码。
- 抽离统一的 Git 子进程封装与错误构造函数，消除多模块重复实现与环境变量漂移。
- 按职责拆分 `src/flow.ts` 为高内聚子模块，同时保持对外导出 API 与既有行为完全兼容。

## 业务范围

- 做：Windows 相对路径 POSIX 归一；平台 API 默认超时与版本同源；公共 `src/git.ts` 与 `src/errors.ts` 抽离；`src/flow.ts` 按职责拆分为无环子模块并经 `src/flow.ts` 统一重导出；对应设计文档、全局用例与回归测试。
- 不做：修改包版本号或资源契约（保持 `0.5.0`）；引入新的第三方运行时依赖；改变 CLI 参数、输出结构或错误码语义；清理本机残留的其他历史任务 worktree。
- 假设：任务 worktree 内可执行 `npm ci` 安装开发依赖以完成编译、类型检查和全量测试。

## 关键行为

- 任务发现与过程自检构造或输出工程相对路径时，统一使用 POSIX `/` 分隔符，确保 Windows 下通过路径安全校验。
- 平台 API 请求默认携带超时信号（`AbortController`），超时后及时中止并抛出稳定错误码 `PLATFORM_API_UNREACHABLE`；`User-Agent` 版本号复用版本常量。
- 所有模块通过统一的 `src/git.ts` 调用 Git（统一注入 `LC_ALL=C` 与 `GIT_TERMINAL_PROMPT=0`），通过统一的 `src/errors.ts` 抛出带稳定错误码的错误。
- `src/flow.ts` 拆分为类型定义、任务文档解析渲染、Git 树摘要与差异、自检评估、验证执行与生命周期编排六个清晰层次，外部导入 `./flow.js` 零破坏。

## 异常与边界

- 平台 API 超时后必须清理定时器并脱敏任何凭据信息，不阻塞进程退出。
- 外部或测试代码直接从 `dist/flow.js` 导入的历史导出符号必须全部保留，不破坏已有契约与集成测试。
- 公共 `git` 封装在子进程失败时保持既有错误结构与非交互行为，不吞掉有效错误输出。

## 验收条件

- AC-1: Windows 下 discoverTaskIds、resume 与 doctor 处理任务记录路径均使用 POSIX 相对路径，不触发不安全的相对路径错误
- AC-2: platform-api.ts 的 HTTP 请求具备默认超时并在超时后返回稳定 PLATFORM_API_UNREACHABLE 错误，且 User-Agent 版本号与 CLI 版本常量同源
- AC-3: 各模块复用统一的 src/git.ts（统一带 LC_ALL=C 与 GIT_TERMINAL_PROMPT=0）和 src/errors.ts，移除重复局部 git() 与 fail()/coded() 定义
- AC-4: src/flow.ts 按职责拆分为高内聚子模块，单文件显著瘦身且所有对外导出 API 与既有行为保持兼容
- AC-5: npm run lint、npm run typecheck、npm run build 与 npm test 全部通过，且新增对应全局用例与回归测试
