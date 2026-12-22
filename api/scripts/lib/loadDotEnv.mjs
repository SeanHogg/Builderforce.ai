import { existsSync, readFileSync } from 'node:fs';

/**
 * Load `KEY=value` pairs from a dotenv-style file into `process.env`.
 *
 * Existing environment variables always win, so an explicit export or a value
 * injected by the container overrides the file. A variable set to an empty
 * string counts as set: that is how a caller switches an optional connection
 * (e.g. the apps track) off instead of inheriting it from the file. A missing file is not an error
 * — the variables may legitimately come from the environment alone.
 *
 * Shared by migrate.mjs and bootstrap-db.mjs, which both read the connection
 * string from api/.env.
 */
export function loadDotEnv(path, { fillEmpty = false } = {}) {
  try {
    const text = readFileSync(path, 'utf8');
    for (const line of text.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
      if (key && (fillEmpty ? !process.env[key] : !(key in process.env))) process.env[key] = val;
    }
  } catch (error) { if (fillEmpty && error.code !== 'ENOENT') throw error; /* file not found – that's fine */ }
}

export function readRawEnv(envPath) {
  const out = {};
  if (!existsSync(envPath)) return out;
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m) out[m[1]] = m[2];
  }
  return out;
}
