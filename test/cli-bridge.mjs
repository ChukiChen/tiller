import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { workerData } from 'node:worker_threads';

const { sab, port } = workerData;
const signal = new Int32Array(sab);
const runnerPath = fileURLToPath(new URL('./cli-runner.mjs', import.meta.url));

let child = null;
let readyPromise = null;
let pending = null;
let nextId = 1;

function notify(response) {
  port.postMessage(response);
  Atomics.store(signal, 0, 1);
  Atomics.notify(signal, 0, 1);
}

function ensureChild() {
  if (child && child.connected && readyPromise) return readyPromise;
  child = fork(runnerPath, [], {
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    windowsHide: true,
    execArgv: [],
  });
  readyPromise = new Promise((resolve, reject) => {
    const onReady = message => {
      if (message && message.ready) {
        child.off('message', onReady);
        resolve(child);
      }
    };
    child.on('message', onReady);
    child.once('error', reject);
    child.once('exit', code => {
      if (pending) {
        const current = pending;
        pending = null;
        current.resolve({ status: code ?? 1, signal: null, stdout: '', stderr: `cli-runner exited (${code ?? 'signal'})` });
      }
      child = null;
      readyPromise = null;
      reject(new Error(`cli-runner exited before ready (${code ?? 'signal'})`));
    });
  });
  child.on('message', message => {
    if (!message || message.ready || !pending) return;
    if (message.id !== pending.id) return;
    const current = pending;
    pending = null;
    current.resolve({
      status: message.status,
      signal: null,
      stdout: message.stdout,
      stderr: message.stderr,
    });
  });
  return readyPromise;
}

port.on('message', async request => {
  if (!request || request.type === 'shutdown') {
    if (child) {
      try { child.kill('SIGTERM'); } catch { /* ignore */ }
      child = null;
      readyPromise = null;
    }
    notify({ shutdown: true });
    return;
  }
  try {
    const active = await ensureChild();
    const id = nextId++;
    const response = await new Promise(resolve => {
      pending = { id, resolve };
      active.send({ id, cwd: request.cwd, args: request.args, env: request.env });
    });
    notify(response);
  } catch (error) {
    notify({
      status: 1,
      signal: null,
      stdout: '',
      stderr: error instanceof Error ? error.stack || error.message : String(error),
    });
  }
});

port.on('close', () => {
  if (child) {
    try { child.kill('SIGTERM'); } catch { /* ignore */ }
    child = null;
  }
});
