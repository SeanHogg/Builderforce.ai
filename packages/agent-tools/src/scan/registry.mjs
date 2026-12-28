/** Register scoped analysis rules without importing any host code. */
export function registerRules(rows) {
  const keys = new Set();
  for (const row of rows) {
    if (!row.id || !['repo', 'diff', 'product'].includes(row.scope)) throw new Error('Invalid analysis rule');
    const key = row.scope + '/' + row.id;
    if (keys.has(key)) throw new Error('Duplicate analysis rule ' + key);
    keys.add(key);
  }
  return rows;
}

/** Compare canonical keys in declaration-independent order. */
export function compareBaseline(keys, baseline) {
  const found = new Set(keys);
  return {
    added: [...found].filter(k => !baseline.has(k)).sort(),
    stale: [...baseline].filter(k => !found.has(k)).sort(),
  };
}

/** Keep source excerpts and diagnostic text out of persisted keys. */
export function findingKey({ analyzer, ruleId, file, line }) {
  return JSON.stringify([analyzer, ruleId, file, line]);
}

export function baselineKeys(text) {
  return new Set(text.split('\n').map(line => line.trim()).filter(line => line && !line.startsWith('#')));
}
