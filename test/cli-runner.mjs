import { runCli } from '../dist/cli.js';

const origCwd = process.cwd();
const origStdoutWrite = process.stdout.write.bind(process.stdout);
const origStderrWrite = process.stderr.write.bind(process.stderr);

function applyEnv(targetEnv) {
  const saved = { ...process.env };
  for (const key of Object.keys(process.env)) {
    if (!Object.hasOwn(targetEnv, key)) delete process.env[key];
  }
  for (const [key, value] of Object.entries(targetEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = String(value);
  }
  return saved;
}

function restoreEnv(saved) {
  for (const key of Object.keys(process.env)) {
    if (!Object.hasOwn(saved, key)) delete process.env[key];
  }
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

process.on('message', async message => {
  if (!message || typeof message !== 'object') return;
  const { id, cwd, args, env } = message;
  const stdoutChunks = [];
  const stderrChunks = [];
  const savedEnv = env ? applyEnv(env) : null;

  const capture = target => (chunk, encoding, callback) => {
    const cb = typeof encoding === 'function' ? encoding : callback;
    const enc = typeof encoding === 'string' ? encoding : 'utf8';
    target.push(Buffer.isBuffer(chunk) ? chunk.toString('utf8') : Buffer.from(String(chunk), enc).toString('utf8'));
    if (typeof cb === 'function') cb();
    return true;
  };

  let status = 0;
  let fatalError = null;
  try {
    process.chdir(cwd);
    process.exitCode = 0;
    process.stdout.write = capture(stdoutChunks);
    process.stderr.write = capture(stderrChunks);
    await runCli(args);
    status = typeof process.exitCode === 'number' ? process.exitCode : 0;
  } catch (error) {
    status = 1;
    fatalError = error instanceof Error ? error.stack || error.message : String(error);
    stderrChunks.push(`${fatalError}\n`);
  } finally {
    process.stdout.write = origStdoutWrite;
    process.stderr.write = origStderrWrite;
    process.exitCode = 0;
    try { process.chdir(origCwd); } catch { /* ignore */ }
    if (savedEnv) restoreEnv(savedEnv);
  }

  process.send?.({
    id,
    status,
    stdout: stdoutChunks.join(''),
    stderr: stderrChunks.join(''),
    ...(fatalError ? { fatalError } : {}),
  });
});

process.send?.({ ready: true });
