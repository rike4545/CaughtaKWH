import { spawn } from 'node:child_process';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

// Both workers speak the same JSON-lines protocol. Scrapling's plain HTTP fetcher is the
// default; CloakBrowser is opt-in through SCRAPE_TRANSPORT.
const TRANSPORTS = {
  scrapling: { name: 'Scrapling', label: 'Scrapling FetcherSession', version: '0.5', worker: './scraplingFetcher.py' },
  cloakbrowser: { name: 'CloakBrowser', label: 'CloakBrowser', version: '0.8.1', worker: './cloakFetcher.py' }
};

export function resolveTransport(value) {
  const key = String(value || '').trim().toLowerCase() || 'scrapling';
  if (!Object.hasOwn(TRANSPORTS, key)) {
    throw new Error(`Unknown SCRAPE_TRANSPORT "${key}". Use one of: ${Object.keys(TRANSPORTS).join(', ')}.`);
  }
  return TRANSPORTS[key];
}

export const transport = resolveTransport(process.env.SCRAPE_TRANSPORT);
const workerPath = fileURLToPath(new URL(transport.worker, import.meta.url));
let child = null;
let nextId = 1;
const pending = new Map();
let closed = false;

function rejectPending(error) {
  for (const entry of pending.values()) entry.reject(error);
  pending.clear();
}

function start() {
  if (child) return;
  const python = process.env.PYTHON || process.env.PYTHON3 || 'python3';
  child = spawn(python, ['-u', workerPath], {
    cwd: process.cwd(),
    stdio: ['pipe', 'pipe', 'inherit'],
    env: process.env
  });
  const lines = readline.createInterface({ input: child.stdout });
  lines.on('line', line => {
    let message;
    try { message = JSON.parse(line); }
    catch { return rejectPending(new Error(transport.name + ' worker returned invalid JSON.')); }
    const entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id);
    entry.resolve(message);
  });
  child.on('error', error => rejectPending(new Error(`Unable to start ${transport.name} worker: ${error.message}`)));
  child.on('exit', (code, signal) => {
    child = null;
    if (!closed) rejectPending(new Error(`${transport.name} worker exited unexpectedly (code=${code}, signal=${signal}). Check its Python installation and the message above.`));
  });
}

export function fetchWithScrapling(url, { proxy = null } = {}) {
  if (closed) return Promise.reject(new Error(transport.name + ' worker is closed.'));
  start();
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    child.stdin.write(JSON.stringify({ id, url, proxy }) + '\n', error => {
      if (error) {
        pending.delete(id);
        reject(error);
      }
    });
  });
}

export async function closeScraplingWorker() {
  closed = true;
  if (!child) return;
  const current = child;
  child = null;
  await new Promise(resolve => {
    current.once('exit', resolve);
    current.stdin.end();
    setTimeout(() => {
      if (current.exitCode === null) current.kill('SIGTERM');
    }, 3000).unref();
  });
  rejectPending(new Error(transport.name + ' worker closed.'));
}
