#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { realpathSync } from 'node:fs';
import { fail } from './errors.js';

export const CLI_VERSION = '0.5.0';

export type PrOutputFormat = 'markdown' | 'json';

export function prOutputFormat(options: { json: boolean; tty: boolean | undefined }): PrOutputFormat {
  return !options.json && options.tty === true ? 'markdown' : 'json';
}

const HELP = `tiller ${CLI_VERSION} — 默认工作流

用法：
  tiller init [path] [--mode project|workspace] [--platform github|gitlab|both] [--repo <repository-path> ...] [--apply]
  tiller status [path]
  tiller doctor [path]
  tiller plan start <YYYYMMDD-plan-id> --title <标题> --goal <目标> --spec <specs 引用> [--spec ...] --item "P-1=标题;size=small;deps=P-0;specs=<引用>;plan=<子规划>" [--item ...]
  tiller plan confirm <YYYYMMDD-plan-id> [--by <确认人>] [--quote "<可选原话>"] [--commit <oid>] [--path <root>]
  tiller plan status <YYYYMMDD-plan-id> [--path <root>]
  tiller plan attach <YYYYMMDD-task-id> --plan <YYYYMMDD-plan-id> --item <条目> [--path <root>]
  tiller start <YYYYMMDD-task-id> --title <标题> (--requirement <需求正文> | --requirement-file <.tiller/specs/...>) [--criterion "AC-1=<验收条件>" ...] [--type feature] [--size small|standard] [--no-spec-change --spec-reason "<理由>"] [--no-design-sync --design-reason "<理由>"] [--complexity low|medium|high|very-high] [--estimate <如 2h|0.5d>] [--target <相对路径> ...] [--summary <中文摘要>] [--slug <英文描述>] [--plan <YYYYMMDD-plan-id> --item <条目>] [--skip-init-gate] [--path <root>]
  tiller resume [YYYYMMDD-task-id] [--path <root>]
  tiller stats [path] [--type <类型>] [--size small|standard] [--stage <阶段或环节>] [--since YYYY-MM-DD] [--until YYYY-MM-DD] [--json] [--path <root>]
  tiller confirm <YYYYMMDD-task-id> requirements|design|acceptance [--by <确认人>] [--quote "<可选原话>"] [--commit <oid>] [--no-spec-change --spec-reason "<理由>"] [--no-design-sync --design-reason "<理由>"] [--complexity low|medium|high|very-high] [--estimate <如 2h|0.5d>] [--path <root>]
  tiller case add <YYYYMMDD-task-id> --module <模块> --kind behavior|interface|performance|security --title <标题> --expected "<预期结果>" --criterion AC-n [--criterion ...] [--precondition <条件> ...] [--step <步骤> ...] [--input <输入> ...] [--input-file <文件> ...] [--priority high|medium|low] [--spec <specs 引用> ...] [--path <root>]
  tiller case add <YYYYMMDD-task-id> --scenario <场景名> --module <模块> [--module ...] --title <标题> --expected "<预期结果>" --criterion AC-n [--criterion ...] [--spec <specs 引用> ...] [--path <root>]
  tiller verify <YYYYMMDD-task-id> --criterion AC-1 [--criterion ...] --test "<文件::测试名>" [--expect-fail] [--verbose] [--path <root>]
  tiller verify <YYYYMMDD-task-id> --criterion AC-1 [--criterion ...] --case CASE-NNN [--verbose] [--path <root>]
  tiller verify <YYYYMMDD-task-id> --criterion AC-1 --test "<文件::测试名>" --reported --command "<外部命令>" --result passed|failed|skipped --reason "<理由>" [--path <root>]
  tiller verify <YYYYMMDD-task-id> --clear-premature [--path <root>]
  tiller check <YYYYMMDD-task-id> [--allow-reported] [--path <root>]
  tiller review <YYYYMMDD-task-id> [--by <评审人>] [--finding <发现> ...] [--blocking <阻塞发现> ...] [--resolve REV-NNN ...] [--path <root>]
  tiller release <YYYYMMDD-task-id> [--path <root>]
  tiller pr <YYYYMMDD-task-id> [--summary <中文摘要>] [--slug <英文描述>] [--module <模块>] [--draft-only] [--path <root>]
  tiller merge <YYYYMMDD-task-id> [--keep-branch] [--path <root>]
  tiller accept <YYYYMMDD-task-id> [--by <确认人>] [--quote "<可选原话>"] [--commit <oid>] [--complexity low|medium|high|very-high] [--estimate <如 2h|0.5d>] [--allow-reported] [--path <root>]
  tiller close <YYYYMMDD-task-id> --reason "<原因>" [--abandon] [--keep-branch] [--path <root>]
  tiller reopen <YYYYMMDD-task-id> --reason "<原因>" [--path <root>]
  tiller recover [path]
  tiller upgrade [path] --plan
  tiller upgrade [path] --apply <plan-id>
  tiller upgrade [path] --adopt <受管文件> [--adopt ...]

默认工作流：
- small：需求确认 → 实现 → 验证；standard：需求 → 设计 → 实现 → 验证。确认记录人、时间、摘要和提交，原话可选。
- 默认人工节点只有需求、设计和交付验收；规划、合入、发布按需确认，没有阶段或审计命令。
- 大功能可先写 .tiller/plans/<id>.md 并确认；start 挂到条目时默认继承粒度，依赖未验收会阻塞。
- task.md 与 state.json 纯分离：start 生成结构化需求写入 task.md（仅保留人读需求与设计正文，无 HTML 注释元数据），state.json 保存元信息、按 11 种任务类型与 small/standard 冻结的 stages 环节状态、确认、验证与评审事实（不兼容旧注释格式）。start 引用稳定 specs；--requirement 仅短目标单行，完整需求正文与 AC-n 只用 --requirement-file（必须位于 .tiller/specs/），文件“验收条件”中的 - AC-n: 正文会导入任务，因此可省略 --criterion；文件无 AC-n 时仍须提供。confirm/verify/review/accept/reopen 仅写 state.json（不改 task.md），确认（含 accept）写入后自动提交本任务记录。任务只引用同一 specs 路径与 AC-n，不写模块前缀或“对照”平行列表；确认前校验正文，原话只作可选附注。4 类代码任务（feature/improvement/bugfix/migration）在 confirm/check/accept 须挂载稳定 specs（模块专题 specs 须在同模块主 requirements.md 挂链）或用 --no-spec-change --spec-reason 显式豁免；standard 代码任务同步校验对应模块主 design.md（或顶层 design.md）已更新且非空壳，或用 --no-design-sync --design-reason 显式豁免；引用 specs 后新增或改写验收点仍以 SPEC_OVERFLOW 阻断。verify 自主执行测试并从私有报告核实。
- stats 扫描 state.json 汇总任务分布与环节健康度，静默跳过无 state.json 的历史任务目录；6 类非代码任务按各自必需环节流转，不强求单元测试。
- review 记录独立评审发现；未解决阻塞项会阻断 check/accept。release 只做发布门禁，不发布包。check 汇总发布清单；已验收任务按验收提交读取代码树与测试，之后代码漂移不误报过期。check 只读，不重写 task.md 或弄脏工作区。
- start 只把任务记录写入任务 worktree，不在 primary 留种子；confirm/accept 写确认后自动提交本任务 .tiller/task/<id>/。init/start 在首次自动提交或建树前预检 Git user.name/user.email，缺失时给出全局设置命令。
- 阶段由 task.md 事实推导；accept 须在 pr 前；pr 默认用 tokenized HTTPS git push 推送任务分支并经平台 API 创建真实 PR/MR，GitHub Git Data API 只在 git 推送失败时可选回退；返回 URL 与编号；--draft-only 仅输出五段草稿。重复 accept 按当前工作区重新核实，改代码后先重新 verify。审阅后用 merge 经 REST API squash 合入并自动 close；merge/close 默认删除本地与远端任务分支，close init-id 同样清理 chore/tiller-init；--keep-branch 保留，分支已不存在或 422 视为已清理，其它删除失败只记 warning。token 从 GITHUB_TOKEN/GH_TOKEN 或 GITLAB_TOKEN/GL_TOKEN 读取，不依赖平台 CLI；网页合入后仍需手动 close，且 close 先验证合入证明，证明不足不清理；未验收或已验收未合入任务终止用 --abandon，只清理本机，不写 primary 任务记录或提交，清理后无记录可读属预期。
- start 对 pending 初始化基线先判祖先，再通过平台 API 查同分支已合入 PR/MR；确认后写入 .tiller/local/ merged 标记并放行（不改跟踪的 project.json），无 token、API 失败或无记录仍阻断，--skip-init-gate 例外。
- close --abandon 在删除前检查调用方 cwd；位于任务 worktree 或 .tiller/local/<id>/ 内时明确拒绝并指引先 cd 到 primary。清理失败保留本机恢复记录，解除占用后可重试，不写 primary task.md 或 abandon 提交。
- standard 须先设计确认再 verify；过早 verify 以 VERIFY_BEFORE_DESIGN 拒绝。历史错序段可用 verify --clear-premature 清除。
- specs 变更只走 start → 任务 worktree 修改 → 随任务 PR/MR 合入；禁止在 main/master 默认分支直改或直推。默认分支上相对任务基线触及 .tiller/specs/ 时，check 按过程卫生阻断；任务分支与已验收历史快照不触发。
- doctor [path] 扫描初始化基线、默认分支 specs 变更、残留任务分支，并从 active worktree 读取进行中任务检查 AC 缺口与数据模型；active 任务缺记录或检查失败按严重项处理，warning 不阻断。
- check 对过薄文档给出可定位提示：空白或占位的 standard 设计、无有效条目的 .tiller/specs/decisions.md、空壳模块设计 design.md；需求“业务范围·做”中的交付路径给 warning；规格/背景未回写时列出路径与提纲。默认不单独阻断。verify 日志含显示命令、起止时间与退出码。当前分支未包含任务编号时 check 提示，分支名用“类型/任务编号[-描述]”。
- 同一 AC 或 CASE 连续两次 verify 失败且无成功核实时，verify/check 要求停止自动重试并按 FLOW-05 报告证据与可选方案；成功核实清零。
- case add 在测试之前登记测试设计（前置条件、步骤、输入、预期结果、类型、优先级、稳定 specs 需求），关联 AC 必须来自所挂需求 specs 的 AC-n，拒绝任务#AC；历史“无”与 task#AC 仍可读。--input-file 可重复读取 UTF-8 文本并保留字面双引号。不保存源码字段，自动分配 CASE 编号；测试名引用 CASE 编号形成反查。check 以 verify 的 AC→测试→CASE 记录核对当前验证，校验模块/场景结构并提示相关回归，同时检查范围、测试弱化、密钥和本机绝对路径。
- pr 从 task.md 和 Git 提交生成五段 PR/MR 说明，默认用 tokenized HTTPS git push 推送分支并经平台 API 创建真实 PR/MR；--draft-only 才只输出草稿。提交用“类型(模块): 中文摘要”，分支用“类型/任务编号[-描述]”；specs/cases-only 范围默认模块 specs，--module 可显式覆盖。验证结果只列当前有效项，历史失败不混入；check 只提示格式问题。
- 验证运行器支持 node-test、junit-maven、junit-gradle 与 pytest；pytest 从私有 JUnit XML 核实。case add 对 junit 运行器输出“可扫描 Node 入口挂 CASE + 内部转调真实 runner”的适配器骨架，入口配置 node-test、真实 Java 仓库配置 junit 运行器，不按扩展名猜语言。upgrade 刷新未修改的受管文件，--adopt 保留用户当前内容并更新摘要；版本号只在正式发布时修改。
`;

function usage(message: string): never {
  fail('INVALID_ARGUMENT', message);
}

export async function runCli(rawArgs = process.argv.slice(2)): Promise<void> {
  const wantsJson = rawArgs.includes('--json');
  const machineJson = wantsJson || process.stdout.isTTY !== true;
  const commandIndex = rawArgs.findIndex(value => !value.startsWith('-'));
  const normalizedArgs = [...rawArgs];
  if (commandIndex >= 0 && rawArgs[commandIndex] === 'upgrade') {
    const planIndex = normalizedArgs.findIndex((value, index) => index > commandIndex && value === '--plan');
    if (planIndex >= 0 && (normalizedArgs[planIndex + 1] === undefined || normalizedArgs[planIndex + 1]!.startsWith('-'))) {
      normalizedArgs[planIndex] = '--plan=preview';
    }
  }
  if (commandIndex >= 0 && rawArgs[commandIndex] === 'init') {
    for (let index = commandIndex + 1; index < normalizedArgs.length; index += 1) {
      if (normalizedArgs[index] === '--apply') normalizedArgs[index] = '--init-apply';
    }
  }
  function output(value: unknown): void {
    process.stdout.write(JSON.stringify(value, null, machineJson ? undefined : 2) + '\n');
  }

  try {
    const { values, positionals, tokens } = parseArgs({
      args: normalizedArgs, allowPositionals: true, strict: true, tokens: true,
      options: {
        help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' },
        json: { type: 'boolean' }, mode: { type: 'string' }, repo: { type: 'string', multiple: true },
        path: { type: 'string' }, title: { type: 'string' }, requirement: { type: 'string' }, 'requirement-file': { type: 'string' },
        reason: { type: 'string' },
        slug: { type: 'string' }, summary: { type: 'string' }, platform: { type: 'string' },
        type: { type: 'string' }, size: { type: 'string' }, target: { type: 'string', multiple: true },
        quote: { type: 'string' }, by: { type: 'string' }, commit: { type: 'string' }, criterion: { type: 'string', multiple: true },
        test: { type: 'string' }, command: { type: 'string' }, result: { type: 'string' },
        reported: { type: 'boolean' }, 'expect-fail': { type: 'boolean' }, 'allow-reported': { type: 'boolean' },
        verbose: { type: 'boolean' }, adopt: { type: 'string', multiple: true },
        plan: { type: 'string' }, item: { type: 'string', multiple: true }, goal: { type: 'string' },
        spec: { type: 'string', multiple: true }, module: { type: 'string', multiple: true },
        kind: { type: 'string' }, scenario: { type: 'string' },
        expected: { type: 'string' }, precondition: { type: 'string', multiple: true }, step: { type: 'string', multiple: true },
        input: { type: 'string', multiple: true }, 'input-file': { type: 'string', multiple: true },
        priority: { type: 'string' }, case: { type: 'string' },
        finding: { type: 'string', multiple: true }, blocking: { type: 'string', multiple: true },
        resolve: { type: 'string', multiple: true }, apply: { type: 'string' }, 'init-apply': { type: 'boolean' }, abandon: { type: 'boolean' },
        'skip-init-gate': { type: 'boolean' }, 'keep-branch': { type: 'boolean' }, 'draft-only': { type: 'boolean' },
        'clear-premature': { type: 'boolean' },
        'no-spec-change': { type: 'boolean' }, 'spec-reason': { type: 'string' },
        'no-design-sync': { type: 'boolean' }, 'design-reason': { type: 'string' },
        complexity: { type: 'string' }, estimate: { type: 'string' },
        stage: { type: 'string' }, since: { type: 'string' }, until: { type: 'string' },
      },
    });
    const seenOptions = new Set<string>();
    for (const token of tokens) {
      if (token.kind !== 'option' || ['repo', 'target', 'criterion', 'item', 'spec', 'module', 'precondition', 'step', 'input', 'input-file', 'finding', 'blocking', 'resolve', 'adopt'].includes(token.name)) continue;
      if (seenOptions.has(token.name)) usage(`选项 --${token.name} 不能重复。`);
      seenOptions.add(token.name);
    }
    if (values.help || rawArgs.length === 0) {
      if (wantsJson) output({ ok: true, help: HELP }); else process.stdout.write(HELP);
    } else if (values.version) {
      if (wantsJson) output({ ok: true, version: CLI_VERSION }); else process.stdout.write(`${CLI_VERSION}\n`);
    } else {
      const [command, second, third] = positionals;
      const flowCommand = ['start', 'resume', 'confirm', 'verify', 'check', 'accept', 'review', 'release', 'merge', 'close', 'reopen'].includes(command ?? '');
      const planCommand = command === 'plan';
      const caseCommand = command === 'case';
      const prCommand = command === 'pr';
      const doctorCommand = command === 'doctor';
      const statsCommand = command === 'stats';
      const allowed = flowCommand
        ? command === 'start' ? ['path', 'title', 'requirement', 'requirement-file', 'type', 'size', 'no-spec-change', 'spec-reason', 'no-design-sync', 'design-reason', 'complexity', 'estimate', 'target', 'criterion', 'plan', 'item', 'slug', 'summary', 'skip-init-gate']
          : command === 'resume' ? ['path']
            : command === 'confirm' ? ['path', 'quote', 'by', 'commit', 'no-spec-change', 'spec-reason', 'no-design-sync', 'design-reason', 'complexity', 'estimate', 'allow-reported']
              : command === 'verify' ? ['path', 'criterion', 'test', 'case', 'command', 'result', 'reported', 'reason', 'expect-fail', 'verbose', 'clear-premature']
                : command === 'accept' ? ['path', 'quote', 'by', 'commit', 'complexity', 'estimate', 'allow-reported']
                  : command === 'review' ? ['path', 'by', 'finding', 'blocking', 'resolve']
                    : command === 'release' ? ['path']
                      : command === 'merge' ? ['path', 'keep-branch']
                      : command === 'close' ? ['path', 'reason', 'abandon', 'keep-branch']
                        : command === 'reopen' ? ['path', 'reason'] : ['path', 'allow-reported']
        : planCommand ? (second === 'start' ? ['path', 'title', 'goal', 'spec', 'item']
          : second === 'confirm' ? ['path', 'quote', 'by', 'commit']
            : second === 'status' ? ['path']
              : second === 'attach' ? ['path', 'plan', 'item'] : [])
          : caseCommand ? second === 'add' ? ['path', 'module', 'kind', 'scenario', 'title', 'spec', 'criterion', 'expected', 'precondition', 'step', 'input', 'input-file', 'priority'] : []
            : prCommand ? ['path', 'slug', 'summary', 'module', 'draft-only']
              : doctorCommand ? ['path']
                : statsCommand ? ['path', 'type', 'size', 'stage', 'since', 'until']
                  : command === 'init' ? ['mode', 'repo', 'platform', 'init-apply']
                    : command === 'upgrade' ? ['plan', 'apply', 'adopt'] : [];
      for (const name of Object.keys(values)) {
        if (!['json', ...allowed].includes(name)) usage(`选项 --${name} 不适用于该命令。`);
      }
      let result: unknown;
      let ready = true;
      let markdownOutput: string | null = null;
      if (flowCommand) {
        const root = resolve(values.path ?? process.cwd());
        if (command === 'start') {
          if (positionals.length !== 2) usage('start 需要一个任务标识。');
          if (!values.title || (!values.requirement === !values['requirement-file'])) {
            usage('start 需要 --title，以及 --requirement 或 --requirement-file 之一；验收条件使用可重复的 --criterion。');
          }
          if (!values.criterion?.length && values['requirement-file'] === undefined) {
            usage('start 使用 --requirement 时至少需要一个 --criterion；--requirement-file 含 AC-n 时可省略。');
          }
          if ((values.plan === undefined) !== (values.item === undefined)) usage('start 的 --plan 和 --item 必须同时提供。');
          if (values.item && values.item.length !== 1) usage('start 的 --item 只能提供一个条目。');
          const { startFlow } = await import('./flow.js');
          result = await startFlow(root, second!, { title: values.title,
            ...(values.requirement === undefined ? {} : { requirement: values.requirement }),
            ...(values['requirement-file'] === undefined ? {} : { requirementFile: values['requirement-file'] }),
            ...(values.type === undefined ? {} : { type: values.type }), ...(values.size === undefined ? {} : { size: values.size }),
            ...(values.complexity === undefined ? {} : { complexity: values.complexity }),
            ...(values.estimate === undefined ? {} : { estimate: values.estimate }),
            ...(values['no-spec-change'] === undefined ? {} : { noSpecChange: values['no-spec-change'] }),
            ...(values['spec-reason'] === undefined ? {} : { specReason: values['spec-reason'] }),
            ...(values['no-design-sync'] === undefined ? {} : { noDesignSync: values['no-design-sync'] }),
            ...(values['design-reason'] === undefined ? {} : { designReason: values['design-reason'] }),
            ...(values.target === undefined ? {} : { targets: values.target }), criteria: values.criterion ?? [],
            ...(values.slug === undefined ? {} : { slug: values.slug }),
            ...(values.summary === undefined ? {} : { summary: values.summary }),
            ...(values['skip-init-gate'] === undefined ? {} : { skipInitGate: values['skip-init-gate'] }),
            ...(values.plan !== undefined && values.item ? { plan: values.plan, item: values.item[0]! } : {}) });
        } else if (command === 'resume') {
          if (positionals.length > 2) usage('resume 最多接受一个任务标识。');
          const { inspectFlow, resumeFlow } = await import('./flow.js');
          if (second) result = { ...await resumeFlow(root, second), check: await inspectFlow(root, second) };
          else result = await resumeFlow(root);
        } else if (command === 'confirm') {
          if (positionals.length !== 3) usage('confirm 需要任务标识和确认节点：requirements、design 或 acceptance。');
          const { confirmFlow } = await import('./flow.js');
          result = await confirmFlow(root, second!, third!, {
            ...(values.quote === undefined ? {} : { quote: values.quote }),
            ...(values.by === undefined ? {} : { by: values.by }),
            ...(values.commit === undefined ? {} : { commit: values.commit }),
            ...(values.complexity === undefined ? {} : { complexity: values.complexity }),
            ...(values.estimate === undefined ? {} : { estimate: values.estimate }),
            ...(values['no-spec-change'] === undefined ? {} : { noSpecChange: values['no-spec-change'] }),
            ...(values['spec-reason'] === undefined ? {} : { specReason: values['spec-reason'] }),
            ...(values['no-design-sync'] === undefined ? {} : { noDesignSync: values['no-design-sync'] }),
            ...(values['design-reason'] === undefined ? {} : { designReason: values['design-reason'] }),
            ...(values['allow-reported'] === undefined ? {} : { allowReported: values['allow-reported'] }),
          });
        } else if (command === 'verify') {
          if (positionals.length !== 2) usage('verify 需要一个任务标识。');
          const { verifyFlow } = await import('./flow-verify.js');
          if (values['clear-premature']) {
            if (values.test || values.case || values.criterion?.length || values.reported || values['expect-fail']
              || values.command !== undefined || values.result !== undefined || values.reason !== undefined) {
              usage('--clear-premature 不能与其它 verify 执行选项同用。');
            }
            result = await verifyFlow(root, second!, { clearPremature: true });
          } else {
            if (!values.test && !values.case) usage('verify 需要 --test "文件::测试名" 或 --case CASE-xxx；清除错序段用 --clear-premature。');
            if (!values.criterion?.length && !values.case) usage('verify 未指定 --case 时至少需要一个 --criterion。');
            if (values.test && values.case) usage('--test 与 --case 只能选一个。');
            if (values.reported) {
              if (!values.test) usage('--reported 需要 --test；--case 必须由 tiller 执行。');
              if (!values.command || !values.result || !values.reason) usage('--reported 需要 --command、--result 和 --reason。');
            } else if (values.command !== undefined || values.result !== undefined || values.reason !== undefined) {
              usage('外部报告需要 --reported；普通验证只需 --test 或 --case。');
            }
            result = await verifyFlow(root, second!, { criteria: values.criterion ?? [],
              ...(values.test === undefined ? {} : { test: values.test }),
              ...(values.case === undefined ? {} : { case: values.case }),
              ...(values.command === undefined ? {} : { command: values.command }),
              ...(values.result === undefined ? {} : { result: values.result }),
              ...(values.reported === undefined ? {} : { reported: values.reported }),
              ...(values.reason === undefined ? {} : { reason: values.reason }),
              ...(values['expect-fail'] === undefined ? {} : { expectFail: values['expect-fail'] }),
              ...(values.verbose === undefined ? {} : { verbose: values.verbose }) });
            ready = (result as { ready?: boolean }).ready !== false;
          }
        } else if (command === 'check') {
          if (positionals.length !== 2) usage('check 需要一个任务标识。');
          const { checkFlow } = await import('./flow-check.js');
          const checked = await checkFlow(root, second!, { allowReported: values['allow-reported'] === true }); result = checked; ready = checked.ready;
        } else if (command === 'accept') {
          if (positionals.length !== 2) usage('accept 需要一个任务标识。');
          const { acceptFlow } = await import('./flow.js');
          result = await acceptFlow(root, second!, {
            ...(values.quote === undefined ? {} : { quote: values.quote }),
            ...(values.by === undefined ? {} : { by: values.by }),
            ...(values.commit === undefined ? {} : { commit: values.commit }),
            ...(values.complexity === undefined ? {} : { complexity: values.complexity }),
            ...(values.estimate === undefined ? {} : { estimate: values.estimate }),
            ...(values['allow-reported'] === undefined ? {} : { allowReported: values['allow-reported'] }),
          });
        } else if (command === 'review') {
          if (positionals.length !== 2) usage('review 需要一个任务标识。');
          const { reviewFlow } = await import('./flow.js');
          result = await reviewFlow(root, second!, {
            ...(values.by === undefined ? {} : { by: values.by }),
            ...(values.finding === undefined ? {} : { findings: values.finding }),
            ...(values.blocking === undefined ? {} : { blocking: values.blocking }),
            ...(values.resolve === undefined ? {} : { resolve: values.resolve }),
          });
          ready = (result as { ready?: boolean }).ready !== false;
        } else if (command === 'release') {
          if (positionals.length !== 2) usage('release 需要一个任务标识。');
          const { releaseFlow } = await import('./flow.js');
          result = await releaseFlow(root, second!);
          ready = (result as { ready?: boolean }).ready !== false;
        } else if (command === 'merge') {
          if (positionals.length !== 2) usage('merge 需要一个任务标识。');
          const { mergeFlow } = await import('./pr.js');
          result = await mergeFlow(root, second!, { keepBranch: values['keep-branch'] === true });
        } else if (command === 'close') {
          if (positionals.length !== 2) usage('close 需要一个任务标识。');
          if (!values.reason) usage('close 需要 --reason "<关闭原因>"；未验收终止请同时使用 --abandon。');
          const { closeFlow } = await import('./flow.js');
          result = await closeFlow(root, second!, values.reason, values.abandon === true,
            { keepBranch: values['keep-branch'] === true });
        } else {
          if (positionals.length !== 2) usage('reopen 需要一个任务标识。');
          if (!values.reason) usage('reopen 需要 --reason "<重开原因>"。');
          const { reopenFlow } = await import('./flow.js');
          result = await reopenFlow(root, second!, values.reason);
        }
      } else if (doctorCommand) {
        if (positionals.length > 2 || (second && values.path)) usage('doctor 最多接受一个工程路径。');
        const { doctorFlow } = await import('./doctor.js');
        const report = await doctorFlow(values.path ?? second ?? process.cwd());
        result = report; ready = report.ready;
      } else if (statsCommand) {
        if (positionals.length > 2 || (second && values.path)) usage('stats 最多接受一个工程路径。');
        const { statsFlow } = await import('./stats.js');
        result = await statsFlow(values.path ?? second ?? process.cwd(), {
          ...(values.type === undefined ? {} : { type: values.type }),
          ...(values.size === undefined ? {} : { size: values.size }),
          ...(values.stage === undefined ? {} : { stage: values.stage }),
          ...(values.since === undefined ? {} : { since: values.since }),
          ...(values.until === undefined ? {} : { until: values.until }),
        });
      } else if (planCommand) {
        const root = resolve(values.path ?? process.cwd());
        if (second === 'start') {
          if (positionals.length !== 3) usage('plan start 需要一个规划标识。');
          if (!values.title || !values.goal || !values.spec?.length || !values.item?.length) usage('plan start 需要 --title、--goal、--spec 和至少一个 --item。');
          const { startPlan } = await import('./plans.js');
          result = await startPlan(root, third!, { title: values.title, goal: values.goal, requirements: values.spec, items: values.item });
        } else if (second === 'confirm') {
          if (positionals.length !== 3) usage('plan confirm 需要一个规划标识。');
          const { confirmPlan } = await import('./plans.js');
          result = await confirmPlan(root, third!, {
            ...(values.quote === undefined ? {} : { quote: values.quote }),
            ...(values.by === undefined ? {} : { by: values.by }),
            ...(values.commit === undefined ? {} : { commit: values.commit }),
          });
        } else if (second === 'status') {
          if (positionals.length !== 3) usage('plan status 需要一个规划标识。');
          const { statusPlan } = await import('./plans.js');
          result = await statusPlan(root, third!);
        } else if (second === 'attach') {
          if (positionals.length !== 3 || !values.plan || !values.item?.length) {
            usage('plan attach 需要任务标识、--plan <规划标识> 和 --item <条目>。');
          }
          if (values.item.length !== 1) usage('plan attach 的 --item 只能提供一个条目。');
          const { attachFlowTask } = await import('./flow.js');
          result = await attachFlowTask(root, third!, values.plan, values.item[0]!);
        } else usage('plan 支持 start、confirm、status 或 attach。');
      } else if (caseCommand) {
        if (second !== 'add' || positionals.length !== 3) usage('case 支持 add <task-id>。');
        if (!values.title || !values.module?.length || !values.expected || !values.criterion?.length) {
          usage('case add 需要 --module、--title、--expected（预期结果）和至少一个 --criterion AC-n。');
        }
        if (!values.scenario && !values.kind) usage('case add 需要 --kind，或使用 --scenario 登记端到端场景。');
        if (!values.scenario && values.module.length !== 1) usage('模块用例只能指定一个 --module；场景可重复 --module 声明经过模块。');
        if (values.scenario && values.kind) usage('--scenario 与 --kind 不能同时使用。');
        const root = resolve(values.path ?? process.cwd());
        const { addGlobalCase } = await import('./cases.js');
        result = await addGlobalCase(root, {
          task: third!, title: values.title,
          requirements: values.spec ?? [], criteria: values.criterion ?? [], modules: values.module,
          preconditions: values.precondition ?? [], steps: values.step ?? [], inputs: values.input ?? [],
          ...(values['input-file'] === undefined ? {} : { inputFiles: values['input-file'] }),
          expected: values.expected,
          ...(values.priority === undefined ? {} : { priority: values.priority }),
          ...(values.module[0] === undefined ? {} : { module: values.module[0] }),
          ...(values.kind === undefined ? {} : { kind: values.kind }),
          ...(values.scenario === undefined ? {} : { scenario: values.scenario }),
        });
      } else if (prCommand) {
        if (positionals.length !== 2) usage('pr 需要一个任务标识。');
        if (values.module && values.module.length > 1) usage('pr 的 --module 只能提供一个显式模块名。');
        const { pullRequestFlow } = await import('./pr.js');
        const created = await pullRequestFlow(resolve(values.path ?? process.cwd()), second!,
          { ...(values.slug === undefined ? {} : { slug: values.slug }),
            ...(values.summary === undefined ? {} : { summary: values.summary }),
            ...(values.module?.[0] === undefined ? {} : { module: values.module[0] }),
            draftOnly: values['draft-only'] === true });
        result = created;
        markdownOutput = created.markdown;
      } else if (command === 'init' || command === 'status' || command === 'recover') {
        if (positionals.length > 2) usage('位置参数过多。');
        const root = second ?? process.cwd();
        const { initialize, inspectProjectStatus, recoverProject } = await import('./core.js');
        if (command === 'init') {
          const mode = values.mode ?? 'project';
          if (mode !== 'project' && mode !== 'workspace') usage('--mode 必须为 project 或 workspace。');
          if (values.platform !== undefined && !['github', 'gitlab', 'both'].includes(values.platform)) {
            usage('--platform 必须为 github、gitlab 或 both。');
          }
          if (mode === 'project' && values.repo) usage('--repo 仅适用于 workspace 模式。');
          const initialized = await initialize({ root, mode, ...(values.repo ? { repositories: values.repo } : {}),
            ...(values.platform === undefined ? {} : { platform: values.platform as 'github' | 'gitlab' | 'both' }) });
          if (values['init-apply'] === true && !initialized.initBaseline) {
            throw Object.assign(new Error('init --apply 需要可创建并推送的 Git 初始化基线；当前没有初始化基线，未执行自动合入。提交 Git HEAD 并配置 origin/token 后重试。'), {
              code: 'INIT_APPLY_UNAVAILABLE',
            });
          }
          const applied = values['init-apply'] === true
            ? await (await import('./init-apply.js')).applyInitBaseline(root, initialized.initBaseline!)
            : null;
          ready = initialized.ready;
          result = applied ? { ...initialized, apply: applied } : initialized;
        } else if (command === 'status') {
          const status = await inspectProjectStatus(root);
          result = status; ready = status.ready;
        } else result = await recoverProject(root);
      } else if (command === 'upgrade') {
        const modes = [Boolean(values.plan), Boolean(values.apply), Boolean(values.adopt?.length)].filter(Boolean).length;
        if (positionals.length > 2 || modes !== 1) usage('upgrade 需要 --plan、--apply <plan-id> 或 --adopt <受管文件>，三者只能选一个。');
        if (values.plan && values.plan !== 'preview') usage('--plan 只需作为预览开关使用，不接收值。');
        const root = second ?? process.cwd();
        const { adoptManagedFiles, applyUpgrade, planUpgrade } = await import('./upgrade.js');
        if (values.adopt?.length) {
          result = await adoptManagedFiles(root, values.adopt);
        } else if (values.apply) {
          const upgraded = await applyUpgrade(root, values.apply);
          ready = upgraded.ready;
          result = upgraded;
        } else {
          const plan = await planUpgrade(root);
          result = { ...plan, issues: plan.conflicts }; ready = plan.ready;
        }
      } else usage(`未知命令：${command ?? ''}`);
      if (markdownOutput !== null && prOutputFormat({ json: wantsJson, tty: process.stdout.isTTY }) === 'markdown') {
        process.stdout.write(markdownOutput);
      }
      else output({ ok: ready, ...result as object });
      if (!ready) process.exitCode = 1;
    }
  } catch (error) {
    const item = error as { code?: string; message?: string; blockingReasons?: unknown[] };
    const rawCode = item.code ?? 'OPERATION_FAILED';
    const code = rawCode.startsWith('ERR_PARSE_ARGS') ? 'INVALID_ARGUMENT' : rawCode;
    const message = item.message ?? String(error);
    if (machineJson) output({ ok: false, error: { code, message }, ...(Array.isArray(item.blockingReasons) ? { blockingReasons: item.blockingReasons } : {}) });
    else process.stderr.write(`${code}: ${message}\n`);
    process.exitCode = code === 'INVALID_ARGUMENT' || code.startsWith('ERR_PARSE_ARGS') ? 2 : 1;
  }
}

function isDirectEntry(): boolean {
  if (!process.argv[1]) return false;
  try { return import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href; }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false; throw error; }
}
if (isDirectEntry()) await runCli();
