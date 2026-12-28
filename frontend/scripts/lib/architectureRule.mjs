import { cyclicComponents } from '../../../packages/code/src/importGraph/cyclicComponents.mjs';
import { relativeModule } from '../../../packages/agent-tools/src/scan/relativeModule.mjs';

const prefix = 'frontend/src/';
const budget = 'frontend/scripts/.frontend-architecture-baseline.json';
const accepts = file => file === budget || (file.startsWith(prefix) && /\.tsx?$/.test(file));

function analyze(texts) {
  const baseline = JSON.parse(texts.get(budget));
  const source = new Map();
  for (const [file, text] of texts) {
    if (file !== budget && accepts(file)) source.set(file.slice(prefix.length), text);
  }
  const files = [...source.keys()];
  const production = files.filter((file) => !/\.(?:test|spec)\.tsx?$/.test(file));
  const client = files.filter((file) => /^\s*['"]use client['"];/.test(source.get(file)));
  const clientPages = client.filter((file) => /(?:^|\/)app\/.*\/page\.tsx$/.test(file) || file === 'app/page.tsx');
  const presentationInfrastructureImports = production
    .filter((file) => /^(?:app|components)\//.test(file))
    .filter((file) => /from\s+['"]@\/infrastructure\//.test(source.get(file)));
  const directEngineConstruction = production
    .filter((file) => /^(?:app|components)\//.test(file))
    .filter((file) => /new\s+(?:BrowserLoRATrainer|MambaEngine|MambaModelProvider)\s*\(/.test(source.get(file)));
  /**
   * Files over 800 lines, WITH their size. Membership alone was the old ratchet, and it
   * could not see a grandfathered file grow: `CreationCanvas.tsx` went from 13,857 to
   * 14,642 lines while the set it sat in stayed exactly the same. So every grandfathered
   * file now carries a CEILING (`oversizedProductionFileLines`): it may shrink — and the
   * shrink is reported as slack to bank — but it may not grow.
   */
  const lineCount = (file) => source.get(file).split(/\r?\n/).length;
  const oversizedProductionFileLines = Object.fromEntries(production
    .filter((file) => lineCount(file) > 800)
    .map((file) => [file, lineCount(file)]));


  /**
   * CIRCULAR STATIC IMPORTS — the one ratchet here that guards a crash rather than
   * a shape.
   *
   * A cycle of `import` statements is a cycle of module EVALUATION, and the module
   * that gets evaluated second sees the first one's `const`s in their temporal dead
   * zone. Read one at module scope and the page does not render at all — it throws
   * `Cannot access 'X' before initialization` before React starts, so there is no
   * error boundary and no partial page, just white. That is exactly how
   * `aiInsightPanels -> AiImpactLens -> WidgetGrid -> widgets/registry ->
   * allWidgets -> hubWidgets -> aiInsightPanels` took down every route including
   * the marketing homepage: the root layout mounts the panel providers, so every
   * visitor entered the loop.
   *
   * What makes it worth a build guard is that the crash is not local to the change
   * that causes it. Every module in the loop is individually correct; the failure
   * appears only in a bundle, only in whichever order the bundler happens to reach
   * them, and it moves when an unrelated import is added elsewhere. So the rule is
   * the whole cycle, not the top-level read: no static import cycles, at all.
   *
   * The escape hatch is the fix, not an exemption — `dynamic(() => import(...))`.
   * An async edge takes no part in module-evaluation order, so it cannot form an
   * initialization loop, and a registry that only needs a component when something
   * renders wanted to be lazy anyway.
   *
   * Type-only imports are erased before runtime and are not counted.
   */
  const byPath = new Map(files.map((file) => [file, true]));
  function resolveImport(spec, fromFile) {
    let base;
    if (spec.startsWith('@/')) base = spec.slice(2);
    else if (spec.startsWith('.')) base = relativeModule(fromFile, spec);
    else return null;
    for (const candidate of [`${base}.ts`, `${base}.tsx`, base + '/index.ts', base + '/index.tsx']) {
      if (byPath.has(candidate)) return candidate;
    }
    return null;
  }
  // `import ... from 'x'` and `export ... from 'x'`, both minus their type-only forms.
  const VALUE_IMPORT = /^\s*import\s+(?!type\s)[\s\S]*?\s*from\s*['"]([^'"]+)['"]/gm;
  const VALUE_REEXPORT = /^\s*export\s+(?!type\s)(?:\*|\{[\s\S]*?\})\s*from\s*['"]([^'"]+)['"]/gm;
  const graph = new Map();
  for (const file of files) {
    const edges = new Set();
    for (const pattern of [VALUE_IMPORT, VALUE_REEXPORT]) {
      pattern.lastIndex = 0;
      for (let match; (match = pattern.exec(source.get(file))); ) {
        const target = resolveImport(match[1], file);
        if (target && target !== file) edges.add(target);
      }
    }
    graph.set(file, [...edges]);
  }
  const findings = [];
  const report = (file, message, line = 1) => findings.push({ file: prefix + file, line, message });
  for (const file of production) {
    if (file !== 'components/Terminal.tsx' && /['"]@xterm\//.test(source.get(file))) {
      report(file, 'Reuse components/Terminal.tsx.');
    }
  }
  if (clientPages.length > baseline.useClientPages) {
    for (const page of clientPages) report(page, 'Client-rooted pages exceed the ceiling of ' + baseline.useClientPages);
  }
  for (const file of presentationInfrastructureImports) {
    if (!baseline.presentationInfrastructureImports.includes(file)) report(file, 'Presentation imports infrastructure.');
  }
  for (const file of directEngineConstruction) {
    if (!baseline.directEngineConstruction.includes(file)) report(file, 'Presentation constructs an engine directly.');
  }
  for (const [file, lines] of Object.entries(oversizedProductionFileLines)) {
    const ceiling = baseline.oversizedProductionFileLines[file] ?? 800;
    if (lines > ceiling) report(file, 'Split this module. Its line limit is ' + ceiling, ceiling + 1);
  }
  for (const members of cyclicComponents(files, graph)) {
    const cycle = members.join(' <-> ');
    if (!baseline.importCycles.includes(cycle)) report(members[0], 'New static import cycle ' + cycle);
  }
  return findings;
}

export const architectureRule = {
  id: 'check:architecture', scope: 'repo', whole: true, targets: ['frontend/src', budget],
  accepts, support: path => path === budget, ready: texts => texts.has(budget), run: analyze,
};
