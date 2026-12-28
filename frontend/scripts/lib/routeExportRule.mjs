import { sourceRule } from '../../../packages/agent-tools/src/scan/sourceRule.mjs';
import { stripComments } from '../../../scripts/lib/stripComments.mjs';

const ROUTE_FILES = /^(page|layout|route|default|error|loading|not-found|template)\.(tsx|ts)$/;

/**
 * Pairs Next refuses to compile in one module, with the resolution that is
 * always right for this codebase. `both` names the two export forms; a rule
 * fires only when BOTH are present.
 */
const EXCLUSIVE_EXPORTS = [
  {
    a: { name: 'metadata', test: /export\s+(?:const|let|var)\s+metadata\b/ },
    b: { name: 'generateMetadata', test: /export\s+(?:async\s+)?function\s+generateMetadata\b|export\s+(?:const|let|var)\s+generateMetadata\b/ },
    fix: 'keep generateMetadata (a localized title needs the async form) and move the static object\'s fields into what it returns',
  },
  {
    a: { name: 'viewport', test: /export\s+(?:const|let|var)\s+viewport\b/ },
    b: { name: 'generateViewport', test: /export\s+(?:async\s+)?function\s+generateViewport\b|export\s+(?:const|let|var)\s+generateViewport\b/ },
    fix: 'keep one of them — generateViewport if any field depends on the request',
  },
];

export const routeExportRule = sourceRule('check:route-exports', ['frontend/src'],
  file => file.startsWith('frontend/src/app/') && ROUTE_FILES.test(file.slice(file.lastIndexOf('/') + 1)),
  (_file, text, report) => {
    const source = stripComments(text);
    for (const rule of EXCLUSIVE_EXPORTS) {
      const first = rule.a.test.exec(source);
      const second = rule.b.test.exec(source);
      if (first && second) report(source.slice(0, Math.max(first.index, second.index)).split('\n').length,
        rule.a.name + ' + ' + rule.b.name + ' exports conflict. ' + rule.fix);
    }
  });
