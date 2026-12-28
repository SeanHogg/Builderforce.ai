import { registerRules } from './registry.mjs';

export const runtimePerformanceRules = registerRules([
  { id: 'startup-module-count', scope: 'product', metric: 'modules' },
  { id: 'filtered-query-bytes', scope: 'product', metric: 'bytes' },
  { id: 'filtered-query-steps', scope: 'product', metric: 'steps' },
]);

function count(value, key) {
  if (!Number.isSafeInteger(value) || value < 0) throw new TypeError('Invalid count for ' + key);
  return value;
}

function fields(value, allowed) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some(key => !allowed.includes(key))) throw new TypeError('Invalid runtime measurements');
}

function label(name) {
  if (typeof name !== 'string' || !name.trim() || name.length > 128) throw new TypeError('Invalid operation name');
}

export function runtimeFindings(metrics, file) {
  fields(metrics, ['startup', 'queries']);
  const { startup, queries = [] } = metrics;
  if (!Array.isArray(queries) || queries.length > 32 || (!startup && !queries.length)) {
    throw new TypeError('Expected startup or up to 32 runtime queries');
  }
  if (startup !== undefined) {
    fields(startup, ['name', 'modules', 'limit']);
    label(startup.name);
  }
  for (const query of queries) {
    fields(query, ['name', 'small', 'large']);
    label(query.name);
    fields(query.small, ['bytes', 'steps']);
    fields(query.large, ['bytes', 'steps']);
  }
  const findings = [];
  function check(rule, target, actual, limit) {
    count(actual, rule.metric);
    count(limit, rule.metric);
    if (actual > limit) findings.push({
      analyzer: 'runtime-performance', ruleId: rule.id, severity: 'error', file, line: 1,
      message: target + ' ' + rule.metric + ' ' + actual + ' exceeds ' + limit,
      snippet: '', target, actual, limit,
    });
  }
  for (const rule of runtimePerformanceRules) {
    if (rule.metric === 'modules') {
      if (startup) check(rule, startup.name, startup.modules, startup.limit);
    } else {
      for (const { name, small, large } of queries) {
        check(rule, name, large[rule.metric], small[rule.metric]);
      }
    }
  }
  return findings;
}
