import { repositoryRules } from '../../../../scripts/lib/repositoryRules.mjs';
import { frontendSourceRules } from '../../../../frontend/scripts/lib/frontendSourceRules.mjs';
import { tableRules } from '../../../../api/scripts/lib/tableRules.mjs';
import { apiSourceRules } from '../../../../api/scripts/lib/apiSourceRules.mjs';
import { routeExportRule } from '../../../../frontend/scripts/lib/routeExportRule.mjs';
import { doAcceptRule } from '../../../../api/scripts/lib/doAcceptRule.mjs';
import { edgeRule } from '../../../../frontend/scripts/lib/edgeRule.mjs';
import { schemaRule } from '../../../../api/scripts/lib/schemaDriftRule.mjs';
import { i18nRule } from '../../../../frontend/scripts/i18nRule.mjs';
import { registerRules, baselineKeys } from './registry.mjs';

export const apiRules = [schemaRule, ...tableRules, doAcceptRule, ...apiSourceRules, ...repositoryRules];
export const webRules = [i18nRule, edgeRule, routeExportRule, ...frontendSourceRules];
export const projectRules = registerRules([...apiRules, ...webRules]);

/** Cross-file checks declare their inputs at the project boundary. */
export function projectRows(rule, texts, cache = new Map(), includeKeys = false) {
  return normalize(rule, rule.run(texts, baselineKeys, cache), includeKeys);
}

function normalize(rule, sites, includeKeys) {
  return sites.map(site => ({
    analyzer: 'guard', ruleId: rule.id, severity: site.severity ?? 'error', snippet: '', file: site.file, line: site.line, message: site.message,
    ...(includeKeys && site.permanent ? { permanent: true } : {}),
    ...(includeKeys && site.key ? { key: site.key } : {}),
  }));
}

export const supportingFile = path => projectRules.some(rule => rule.support?.(path));
export const supportLimit = 4 * 1024 * 1024;

/** Hold compact facts until all the modules in a cross-file syntax check have been visited. */
export function prepareProjects(texts, enabled) {
  const pending = projectRules.filter(r => r.prepare && enabled(r.id) && r.ready(texts))
    .map(rule => ({ rule, check: rule.prepare(texts) }));
  return {
    candidate: file => pending.some(({ check }) => check.candidate(file)),
    plan(file) { return pending.flatMap(({ check }, i) => check.candidate(file) ? [i] : []); },
    contexts: pending.map(({ rule, check }) => [rule.id, check.context]),
    collect(file, facts) {
      for (const [i, value] of facts) pending[i].check.collect(file, value);
    },
    consume(file, parsed) {
      for (const { rule, check } of pending) {
        if (check.candidate(file)) check.collect(file, rule.measure(file, parsed, check.context));
      }
    },
    finish: () => pending.flatMap(({ rule, check }) => normalize(rule, check.finish(), false)),
  };
}
