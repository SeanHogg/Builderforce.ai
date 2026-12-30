import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// A local report is reusable only for the exact same ordered snapshot. Lengths
// frame the input so a filename or a string containing delimiters cannot alias
// another entry. Include the scanner itself by restricting reuse to its own tree.
export function snapshotKey(texts, config) {
  const hash = createHash('sha256').update(JSON.stringify(config));
  for (const [file, text] of texts) {
    hash.update(JSON.stringify([file, text.length])).update(text);
  }
  return hash.digest('hex');
}

const digest = text => createHash('sha256').update(text).digest('hex');
export const reports = ['findings.json', 'meta.json', 'coverage.json', 'code-health.json'];

export function readReports(out, key) {
  if (!key) return;
  try {
    const entry = JSON.parse(readFileSync(join(out, '.scan-state'), 'utf8'));
    if (entry.key !== key) return;
    const [findings, meta, , health] = reports.map(file => {
      const text = readFileSync(join(out, file), 'utf8');
      if (digest(text) !== entry[file]) throw new Error('Report changed');
      return file === 'coverage.json' ? undefined : JSON.parse(text);
    });
    return { findings, health, ...meta };
  } catch {
    // A missing, interrupted or edited report is a cache miss.
    return;
  }
}

export function recordReports(out, key) {
  const entry = { key };
  for (const file of reports) entry[file] = digest(readFileSync(join(out, file)));
  writeFileSync(join(out, '.scan-state'), JSON.stringify(entry));
}
