# 代码质量优化：Windows路径修复、公共抽离与flow拆分

<!-- tiller-task:v1 {"version":1,"id":"20261128-code-quality-refactor","type":"improvement","size":"standard","created":"2026-11-28T14:02:52.293Z","base":"579d969f632b27400c8f9c291d747ffd17f18bef","scope":["src","test",".tiller/cases",".tiller/specs",".tiller/context"],"format":"structured","slug":"code-quality-refactor","summary":"修复Windows路径与API超时、抽离公共模块并拆分flow"} -->

## 需求

需求来源：`.tiller/specs/modules/workflow/code-quality-refactor.md`

### 使用场景

- 开发者在 Windows 下运行 `tiller resume` 或 `tiller doctor` 检查存在活跃 worktree 的工程时，路径校验不应因反斜杠触发报错。
- 调用 GitHub/GitLab REST API 遇到网络阻塞时，命令需在有限时间内失败退出而非无限挂起。
- 维护者迭代工作流能力时，需要统一的 Git/错误基础设施以及边界清晰的子模块，而不是在 2,600+ 行的单文件中继续堆叠分支。

### 目标

- 修复任务发现与过程自检在 Windows 下的相对路径分隔符缺陷。
- 为平台 API 请求增加默认超时并消除 User-Agent 版本号硬编码。
- 抽离公共 Git 封装与错误模块，消除多处重复实现和环境变量不一致。
- 按职责拆分核心流程实现为高内聚子模块，保持所有对外导出接口与既有行为兼容。

### 业务范围

- 做：Windows 相对路径 POSIX 归一；平台 API 默认超时与版本同源；公共 Git 与错误辅助抽离；核心流程按职责拆分并保持对外接口兼容；同步设计说明、全局用例与回归测试。
- 不做：修改版本号（保持 `0.5.0`）；引入新的运行时依赖；改变 CLI 参数、输出格式或错误码契约；清理范围外的历史本机 worktree。
- 假设与待确认：在任务 worktree 中安装开发依赖以执行编译、类型检查与全量测试；仅做本地修改与提交，远端推送/PR/合入另行授权。

### 关键行为

- 任务发现与过程自检始终以 POSIX `/` 构造与输出相对路径，Windows 下不再因 `\` 被路径校验拒绝。
- 平台 API 请求默认带超时中止机制并在超时后抛出 `PLATFORM_API_UNREACHABLE`，请求头版本号与版本常量同源。
- 统一由公共 Git 模块执行子进程（固定 `LC_ALL=C`、`GIT_TERMINAL_PROMPT=0`）并由公共错误模块构造带错误码异常，移除各处重复实现。
- 核心流程按「类型 → 任务文档 → Git 树与差异 → 自检评估 → 验证执行 → 生命周期编排」分层拆分，主入口重导出全部公开符号。

### 异常与边界

- 平台 API 超时后必须清理定时器并脱敏 token，避免句柄泄漏或凭据泄露。
- 既有外部调用方与测试导入的所有符号与行为必须零回归。
- 输入无效、依赖缺失或检查未通过时返回明确错误，不静默降级。

### 验收条件

- AC-1: Windows 下 discoverTaskIds、resume 与 doctor 处理任务记录路径均使用 POSIX 相对路径，不触发不安全的相对路径错误
- AC-2: platform-api.ts 的 HTTP 请求具备默认超时并在超时后返回稳定 PLATFORM_API_UNREACHABLE 错误，且 User-Agent 版本号与 CLI 版本常量同源
- AC-3: 各模块复用统一的 src/git.ts（统一带 LC_ALL=C 与 GIT_TERMINAL_PROMPT=0）和 src/errors.ts，移除重复局部 git() 与 fail()/coded() 定义
- AC-4: src/flow.ts 按职责拆分为高内聚子模块，单文件显著瘦身且所有对外导出 API 与既有行为保持兼容
- AC-5: npm run lint、npm run typecheck、npm run build 与 npm test 全部通过，且新增对应全局用例与回归测试

## 设计

### 方案

1. **Windows 路径归一（AC-1）**：
   - `discoverTaskIds` 改用 POSIX 模板字符串拼接 `.tiller/local/<id>/worktrees/...` 相对路径，避免 Windows 下 `path.join` 产出 `\` 触发 `validateRelativePath` 拒绝。
   - `doctor.ts` 的 `modelCheck` 对 `path.relative(root, file)` 做 `.split(path.sep).join('/')` 归一。
2. **平台 API 超时与版本同源（AC-2）**：
   - 在 `platform-api.ts` 定义 `DEFAULT_API_TIMEOUT_MS = 30_000`，内部 `api()` 使用 `AbortController` + `setTimeout`（`finally` 中 `clearTimeout`）传入 `fetchImpl` 的 `signal`，超时触发时抛出 `PLATFORM_API_UNREACHABLE` 并标明超时；提供可选 `timeoutMs` 参数供测试覆盖短超时。
   - `User-Agent` 改为复用 `project-metadata.ts` 的 `RESOURCE_VERSION`（与 `cli.ts` 的 `CLI_VERSION = '0.5.0'` 保持一致）。
3. **抽离公共模块（AC-3）**：
   - 新增 `src/errors.ts`：导出 `TillerError extends Error`（含 `code` 与可选 `status`）及 `fail(code, message, status?)`，替换各模块重复的 `fail()`/`coded()`。
   - 新增 `src/git.ts`：导出 `runGit` 与 `runGitBytes`，统一 `LC_ALL: 'C'`、`GIT_TERMINAL_PROMPT: '0'`、`maxBuffer` 与结果结构，替换 9+ 处局部 `git()` 封装。
4. **拆分 `src/flow.ts`（AC-4）**：
   - 保持严格无环分层：`flow-types.ts`（类型与常量）→ `flow-doc.ts`（任务文档解析/渲染、规格挂载、确认摘要、重试计数、`readTask`/`discoverTaskIds`）→ `flow-git.ts`（代码树摘要、差异、测试弱化、提交记录）→ `flow-check.ts`（阶段推导、逐条 AC 评估、`inspectFlow`/`checkFlow`）→ `flow-verify.ts`（测试进程执行、日志与基线验证、`verifyFlow`）→ `flow.ts`（`start/attach/resume/confirm/accept/review/release/close/reopen` 编排并重导出全部既有公开符号）。
   - 同步更新 `.tiller/specs/design.md` 的模块职责表，保留 `src/flow.ts` 等既有契约项。

### 失败处理

- 所有改动严格限制在独立任务 worktree 分支 `refactor/20261128-code-quality-refactor`，主干 `main` 零修改；若重构中发现循环依赖或回归，按单模块回退排查。
- 平台 API 超时异常统一经过 `redact()` 脱敏并在 `finally` 释放定时器；公共 `git` 封装保留非零退出码与 `stderr`，由调用方按原策略处理。

### 取舍

- 选择通过 `src/flow.ts` 作为外观层重导出全部符号而非要求所有调用方改路径，以保证外部引用和测试零破坏。
- `User-Agent` 复用 `project-metadata.ts` 的 `RESOURCE_VERSION` 而不让 `platform-api.ts` 反向依赖 `cli.ts`，避免循环依赖同时不触发 `CASE-314` 对 `src/cli.ts` 字面量 `CLI_VERSION = '0.5.0'` 的检查。
- 不引入第三方 HTTP 或 lint 依赖，延续零运行时依赖原则。

### 影响与风险

- 影响集中在 `src/` 内部组织、新增回归测试、`test/rules.test.mjs` 中的全局用例总数断言以及 `.tiller/specs/design.md` 的模块清单。
- 主要风险是拆分 `flow.ts` 时可能遗漏内部共享状态（如 `gitObjectFormats` 缓存）或改变细微导出签名；通过 `tsc --noEmit`、全量测试（rules/contracts/integration/e2e）及 `test:package` 缓解。

### 验证入口

- `npm run lint`、`npm run typecheck`、`npm run build`
- `tiller verify` 逐条核实 AC-1 ~ AC-5 对应的新增全局用例与回归测试
- `npm test` 全量四套测试套件回归

## 确认

| 部分 | 确认人 | 时间 | 短提交 | 原话 |
| --- | --- | --- | --- | --- |
| 需求 | ChukiChen | 2026-11-28T14:06:14.736Z | 579d969f632b | 确认 需求与设计 |
| 设计 | ChukiChen | 2026-11-28T14:06:15.977Z | ceb11792c7c4 | 确认 需求与设计 |
| 交付验收 | ChukiChen | 2026-11-29T01:15:57.745Z | e5abf22801c8 | 确认 |

<!-- tiller-confirm:v1 {"gate":"requirements","object":"需求正文（目标、范围与验收条件）","subject":"3bb0e755ee4cb9934c06ad9a19e3c2b90d1d4532ee8468a217f896db42c8f27f","commit":"579d969f632b27400c8f9c291d747ffd17f18bef","by":"ChukiChen","quote":"确认 需求与设计","at":"2026-11-28T14:06:14.736Z"} -->
<!-- tiller-confirm:v1 {"gate":"design","object":"设计正文","subject":"cb6335c178e9d4982e4c9627170e01c23bde09d634a1f9af760229f3f06f1516","commit":"ceb11792c7c420f03e746f8a73b7db8c661e25c9","by":"ChukiChen","quote":"确认 需求与设计","at":"2026-11-28T14:06:15.977Z"} -->
<!-- tiller-confirm:v1 {"gate":"acceptance","object":"当前交付（需求、设计、验证与提交）","subject":"1a7e6d6519890d0ce8d246c6b428e7f58aa7ced98b87aa03565138e9674e2f8c","commit":"e5abf22801c83c1e5122e6832b2cd3bc9c9bbadc","by":"ChukiChen","quote":"确认","at":"2026-11-29T01:15:57.745Z"} -->

## 验证

### run-1
<!-- tiller-verify:v1 {"command":"node '\u002d\u002dtest-name-pattern=^CASE-363 Windows 下任务发现、resume 与 doctor 使用 POSIX 相对路径$' \u002d\u002dtest-reporter=./.tiller/local/verify-zp7Lyx/reporter.mjs \u002d\u002dtest-reporter-destination=.tiller/local/verify-zp7Lyx/report.jsonl test/code-quality-refactor.test.mjs","exitCode":0,"tree":"7680f91156ebc0dd7e3f61e2e4c6bc97de27a48c664dffa07ca4ace94e6099c6","commit":"e5abf22801c83c1e5122e6832b2cd3bc9c9bbadc"} -->
- 条件：AC-1
- 测试：test/code-quality-refactor.test.mjs::CASE-363 Windows 下任务发现、resume 与 doctor 使用 POSIX 相对路径
- 用例：CASE-363
- 结果：passed
- 来源：executed
- 核实：已核实
- 日志：.tiller/local/20261128-code-quality-refactor/logs/run-1.log
- 提交：e5abf22801c8
- 时间：2026-11-28T14:51:10.510Z

### run-2
<!-- tiller-verify:v1 {"command":"node '\u002d\u002dtest-name-pattern=^CASE-364 平台 API 请求具备默认超时且 User-Agent 与版本常量同源$' \u002d\u002dtest-reporter=./.tiller/local/verify-qZ7iWU/reporter.mjs \u002d\u002dtest-reporter-destination=.tiller/local/verify-qZ7iWU/report.jsonl test/code-quality-refactor.test.mjs","exitCode":0,"tree":"7680f91156ebc0dd7e3f61e2e4c6bc97de27a48c664dffa07ca4ace94e6099c6","commit":"e5abf22801c83c1e5122e6832b2cd3bc9c9bbadc"} -->
- 条件：AC-2
- 测试：test/code-quality-refactor.test.mjs::CASE-364 平台 API 请求具备默认超时且 User-Agent 与版本常量同源
- 用例：CASE-364
- 结果：passed
- 来源：executed
- 核实：已核实
- 日志：.tiller/local/20261128-code-quality-refactor/logs/run-2.log
- 提交：e5abf22801c8
- 时间：2026-11-28T14:51:27.674Z

### run-3
<!-- tiller-verify:v1 {"command":"node '\u002d\u002dtest-name-pattern=^CASE-365 各模块复用公共 git 与 errors 工具且无重复局部实现$' \u002d\u002dtest-reporter=./.tiller/local/verify-zeslh0/reporter.mjs \u002d\u002dtest-reporter-destination=.tiller/local/verify-zeslh0/report.jsonl test/code-quality-refactor.test.mjs","exitCode":0,"tree":"7680f91156ebc0dd7e3f61e2e4c6bc97de27a48c664dffa07ca4ace94e6099c6","commit":"e5abf22801c83c1e5122e6832b2cd3bc9c9bbadc"} -->
- 条件：AC-3
- 测试：test/code-quality-refactor.test.mjs::CASE-365 各模块复用公共 git 与 errors 工具且无重复局部实现
- 用例：CASE-365
- 结果：passed
- 来源：executed
- 核实：已核实
- 日志：.tiller/local/20261128-code-quality-refactor/logs/run-3.log
- 提交：e5abf22801c8
- 时间：2026-11-28T14:51:34.696Z

### run-4
<!-- tiller-verify:v1 {"command":"node '\u002d\u002dtest-name-pattern=^CASE-366 flow\\.ts 拆分后保持全部导出 API 兼容且单文件显著瘦身$' \u002d\u002dtest-reporter=./.tiller/local/verify-lkkGo6/reporter.mjs \u002d\u002dtest-reporter-destination=.tiller/local/verify-lkkGo6/report.jsonl test/code-quality-refactor.test.mjs","exitCode":0,"tree":"7680f91156ebc0dd7e3f61e2e4c6bc97de27a48c664dffa07ca4ace94e6099c6","commit":"e5abf22801c83c1e5122e6832b2cd3bc9c9bbadc"} -->
- 条件：AC-4
- 测试：test/code-quality-refactor.test.mjs::CASE-366 flow.ts 拆分后保持全部导出 API 兼容且单文件显著瘦身
- 用例：CASE-366
- 结果：passed
- 来源：executed
- 核实：已核实
- 日志：.tiller/local/20261128-code-quality-refactor/logs/run-4.log
- 提交：e5abf22801c8
- 时间：2026-11-28T14:51:41.894Z

### run-5
<!-- tiller-verify:v1 {"command":"node '\u002d\u002dtest-name-pattern=^CASE-367 代码质量优化全量校验与测试契约同步通过$' \u002d\u002dtest-reporter=./.tiller/local/verify-ml498x/reporter.mjs \u002d\u002dtest-reporter-destination=.tiller/local/verify-ml498x/report.jsonl test/code-quality-refactor.test.mjs","exitCode":0,"tree":"7680f91156ebc0dd7e3f61e2e4c6bc97de27a48c664dffa07ca4ace94e6099c6","commit":"e5abf22801c83c1e5122e6832b2cd3bc9c9bbadc"} -->
- 条件：AC-5
- 测试：test/code-quality-refactor.test.mjs::CASE-367 代码质量优化全量校验与测试契约同步通过
- 用例：CASE-367
- 结果：passed
- 来源：executed
- 核实：已核实
- 日志：.tiller/local/20261128-code-quality-refactor/logs/run-5.log
- 提交：e5abf22801c8
- 时间：2026-11-28T14:51:48.916Z

## 自检

交付前运行 check；验收后运行 accept。
