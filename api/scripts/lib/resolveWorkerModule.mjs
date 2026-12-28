import { relativeModule } from '../../../packages/agent-tools/src/scan/relativeModule.mjs';

function resolveModule(from, spec, texts) {
  if (!spec.startsWith('.')) return;
  const base = relativeModule(from, spec);
  if (!base) return;
  return [base, base + '.ts', base.replace(/\.js$/, '.ts'), base + '/index.ts']
    .find(path => path.endsWith('.ts') && texts.has(path));
}

const IMPORT = /(?:^|\n)\s*(import|export)\s+(type\s+)?(?:[^'"`;]*?\s+from\s+)?['"]([^'"]+)['"]/g;
const DYNAMIC = /import\(\s*['"]([^'"]+)['"]\s*\)/g;

function graphRule(worker, forbidden) {
  const entry = 'api/src/' + worker + 'Worker.ts';
  return {
    id: 'check:' + worker + '-worker-graph', scope: 'repo', targets: ['api/src'], whole: true,
    accepts: path => path.startsWith('api/src/') && path.endsWith('.ts'),
    ready: texts => texts.has(entry),
    run(texts) {
      const parent = new Map([[entry, null]]);
      const queue = [entry];
      const violations = [];
      for (const file of queue) {
        const text = texts.get(file);
        const specs = [];
        for (const m of text.matchAll(IMPORT)) if (!m[2]) specs.push(m[3]);
        for (const m of text.matchAll(DYNAMIC)) specs.push(m[1]);
        for (const spec of specs) {
          const target = resolveModule(file, spec, texts);
          if (!target || parent.has(target)) continue;
          parent.set(target, file);
          if (forbidden.some(prefix => target.startsWith('api/src/' + prefix))) {
            const chain = [];
            for (let at = target; at; at = parent.get(at)) chain.unshift(at);
            violations.push({ file, line: text.slice(0, text.indexOf(spec)).split('\n').length, message: chain.join(' → ') });
          } else queue.push(target);
        }
      }
      return violations;
    },
  };
}

export const workerRules = [
  graphRule('gateway', ['index.ts', 'composition/']),
  graphRule('sites', [
    'index.ts', 'composition/', 'presentation/', 'application/llm/', 'application/runtime/',
    'application/brain/', 'application/swimlane/', 'infrastructure/relay/',
  ]),
];
