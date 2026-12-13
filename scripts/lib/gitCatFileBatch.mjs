/**
 * ONE long-lived `git cat-file --batch` process that answers every blob read of a scan: a request is one line
 * (`<ref>:<path>`), the answer is `<oid> <type> <size>\n<bytes>\n`, or `<name> missing\n` when the path does not exist at that
 * ref. Reading N files costs ONE process, never N (`git show` per file took 41 minutes over a monorepo).
 *
 * `read(spec)` resolves the blob's text, or null when git says the object is missing; any other failure (git dying, a
 * malformed answer, an ambiguous name) rejects, so a broken git is never read as "the file is absent".
 */
import { spawn } from 'node:child_process';

const MISSING = / missing$/;
const HEADER = /^[0-9a-f]+ (\w+) (\d+)$/;

/**
 * @param {object} deps
 * @param {string} [deps.cwd]       the repository root
 * @param {typeof spawn} [deps.spawnProcess]  injected in tests
 * @returns {{ read(spec: string): Promise<string | null>, close(): void }}
 */
export function openCatFileBatch({ cwd, spawnProcess = spawn } = {}) {
  const child = spawnProcess('git', ['cat-file', '--batch'], { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
  /** git's own words, kept (bounded) so a rejection says WHY git died. */
  let stderr = '';
  child.stderr?.on('data', (chunk) => { if (stderr.length < 2000) stderr += chunk.toString(); });
  /** @type {Array<{ resolve(v: string | null): void, reject(e: Error): void }>} */
  const waiting = [];
  let buffer = Buffer.alloc(0);
  let failure;

  const fail = (error) => {
    failure ??= error;
    for (const w of waiting.splice(0)) w.reject(failure);
  };

  const drain = () => {
    while (waiting.length > 0) {
      const newline = buffer.indexOf(10);
      if (newline < 0) return;
      const header = buffer.toString('utf8', 0, newline);
      if (MISSING.test(header)) {
        buffer = buffer.subarray(newline + 1);
        waiting.shift().resolve(null);
        continue;
      }
      const match = HEADER.exec(header);
      if (!match) return fail(new Error(`git cat-file answered "${header.slice(0, 120)}"`));
      const size = Number(match[2]);
      const end = newline + 1 + size;
      if (buffer.length < end + 1) return; // the rest of the blob has not arrived
      const text = match[1] === 'blob' ? buffer.toString('utf8', newline + 1, end) : null;
      buffer = buffer.subarray(end + 1);
      waiting.shift().resolve(text);
    }
  };

  child.stdout.on('data', (chunk) => { buffer = Buffer.concat([buffer, chunk]); drain(); });
  child.on('error', (error) => fail(error));
  child.on('close', (code) => { if (waiting.length > 0) fail(new Error(`git cat-file exited ${code} with ${waiting.length} read(s) pending${stderr.trim() ? `: ${stderr.trim()}` : ''}`)); });
  child.stdin.on('error', (error) => fail(error));

  return {
    read(spec) {
      if (spec.includes('\n')) return Promise.reject(new Error('a path with a newline cannot be read through git cat-file --batch'));
      if (failure) return Promise.reject(failure);
      return new Promise((resolve, reject) => {
        waiting.push({ resolve, reject });
        child.stdin.write(`${spec}\n`);
      });
    },
    close() { child.stdin.end(); },
  };
}
