// Starts the Python converter (backend/) and stops it with us.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';

export const pythonIn = (root) => path.join(root, 'backend/.venv/bin/python');

// Gives back { url, stop }. `url` is empty if it isn't set up or didn't start.
export function startConverter({ root, dashboard, port = 8777, python = pythonIn(root) }) {
  if (!existsSync(python)) return Promise.resolve({ url: '', problem: 'setup', stop() {} });
  return new Promise((resolve) => {
    const child = spawn(python, ['-m', 'backend.server', '--child', '--port', String(port), '--dashboard', dashboard], { cwd: root, stdio: ['pipe', 'pipe', 'inherit'] });
    const stop = () => { child.kill(); };
    child.stdin.on('error', () => {});
    createInterface({ input: child.stdout }).on('line', (line) => {
      const m = /^Studio: (\S+)/.exec(line);
      if (m) resolve({ url: m[1].replace(/\/$/, ''), problem: '', stop });
    });
    const gone = () => resolve({ url: '', problem: 'stopped', stop() {} });
    child.on('error', gone);
    child.on('exit', gone);
  });
}
