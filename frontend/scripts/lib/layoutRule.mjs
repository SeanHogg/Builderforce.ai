import { relativeModule } from '../../../packages/agent-tools/src/scan/relativeModule.mjs';

const srcDir = 'frontend/src/';
const layoutFile = srcDir + 'app/layout.tsx';
export const layoutRule = {
  id: 'check:root-layout-providers', scope: 'repo', whole: true, targets: ['frontend/src'],
  accepts: path => path.startsWith(srcDir) && /\.tsx?$/.test(path),
  ready: texts => texts.has(layoutFile), run: layoutProviders,
};

function layoutProviders(texts) {
  const CONTRACTS = [
    { provider: 'AuthProvider', hooks: ['useAuth'] },
    { provider: 'ConfirmProvider', hooks: ['useConfirm'] },
    { provider: 'ToastProvider', hooks: ['useToast'] },
  ];

  /**
   * A module's CODE, with its comments removed.
   *
   * A hook named in prose is not a call. `ConfirmProvider`'s doc comment says a
   * non-destructive action "takes a toast (`useToast()`)", and `ToastProvider`'s says
   * the destructive path is "`useConfirm()`" — each is the other's documentation, and a
   * raw-text scan read both as calls. That failed the frontend deploy on a provider tree
   * that could not throw, and it made the guard's own advice ("move it inside the other
   * provider") impossible to follow: swapping the two trips the other contract on the
   * other comment. Comments go before any pattern runs — for the hook calls, the imports
   * (a commented-out import is not an edge) and the layout's own JSX (`{/* … *\/}`).
   */
  const COMMENTS = /\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm;
  function codeOf(file) {
    return texts.get(file).replace(COMMENTS, '');
  }

  const failures = [];
  const layout = codeOf(layoutFile);

  // --- Module resolution ------------------------------------------------------
  const CANDIDATE_SUFFIXES = ['', '.tsx', '.ts', '/index.tsx', '/index.ts'];

  function resolveSpecifier(specifier, fromFile) {
    let base;
    if (specifier.startsWith('@/')) base = srcDir + specifier.slice(2);
    else if (specifier.startsWith('.')) base = relativeModule(fromFile, specifier);
    else return null; // a package — outside the app's own graph
    for (const suffix of CANDIDATE_SUFFIXES) {
      const candidate = `${base}${suffix}`;
      if (texts.has(candidate)) return candidate;
    }
    return null;
  }

  /** Every `from '...'` specifier in a module, resolved to a file inside `src`. */
  function importsOf(file) {
    const text = codeOf(file);
    const found = [];
    for (const match of text.matchAll(/from\s+['"]([^'"]+)['"]/g)) {
      const resolved = resolveSpecifier(match[1], file);
      if (resolved) found.push(resolved);
    }
    return found;
  }

  /**
   * Does `file`, or anything it imports, CALL one of `hooks`? Breadth-first over the
   * app's own module graph, so a component that renders an auth-reading child two
   * levels down is caught as surely as one that reads the session itself.
   */
  const reachCache = new Map();
  function reachesHook(file, hooks) {
    const cacheKey = `${hooks.join('|')}::${file}`;
    const cached = reachCache.get(cacheKey);
    if (cached !== undefined) return cached;

    const callsAHook = hooks.map((hook) => new RegExp(String.raw`\b${hook}\s*\(`));
    const seen = new Set();
    const queue = [file];
    let hit = null;
    while (queue.length > 0 && hit === null) {
      const current = queue.shift();
      if (seen.has(current)) continue;
      seen.add(current);
      const text = codeOf(current);
      const index = callsAHook.findIndex((pattern) => pattern.test(text));
      if (index !== -1) hit = { hook: hooks[index], file: current };
      else queue.push(...importsOf(current));
    }
    reachCache.set(cacheKey, hit);
    return hit;
  }

  const inSrc = (file) => file.slice(srcDir.length);

  // --- The layout's own imports: component name -> module ---------------------
  const layoutImports = new Map();
  for (const match of layout.matchAll(/import\s+(?:type\s+)?([^;]+?)\s+from\s+['"]([^'"]+)['"]/g)) {
    const [, clause, specifier] = match;
    const resolved = resolveSpecifier(specifier, layoutFile);
    if (!resolved) continue;
    for (const name of clause.replace(/[{}]/g, ' ').split(',')) {
      const bound = name.trim().split(/\s+as\s+/).pop()?.trim();
      if (bound && /^[A-Z]/.test(bound)) layoutImports.set(bound, resolved);
    }
  }

  // --- Check each contract ----------------------------------------------------
  for (const { provider, hooks } of CONTRACTS) {
    const open = layout.indexOf(`<${provider}`);
    const close = layout.indexOf(`</${provider}>`);
    if (open === -1 || close === -1) {
      failures.push(`${provider} is not mounted in src/app/layout.tsx — has the root provider tree changed?`);
      continue;
    }
    const outside = layout.slice(0, open) + layout.slice(close);
    const rendered = new Set(
      [...outside.matchAll(/<([A-Z][A-Za-z0-9_]*)/g)].map((match) => match[1]).filter((name) => name !== provider),
    );

    for (const name of rendered) {
      // Not `module`: assigning that identifier is a Next lint error, because a
      // bundled CommonJS scope has one of its own.
      const componentFile = layoutImports.get(name);
      if (!componentFile) continue; // not one of the app's own components
      const hit = reachesHook(componentFile, hooks);
      if (!hit) continue;
      const how = hit.file === componentFile
        ? `calls ${hit.hook}()`
        : `reaches ${hit.hook}() through ${inSrc(hit.file)}`;
      failures.push(
        `<${name} /> is rendered OUTSIDE <${provider}> in src/app/layout.tsx, and it ${how} — `
        + 'which throws when there is no provider above it. The root layout renders on EVERY route, '
        + 'so this fails the server render of the whole app, and the build reports it as one broken '
        + `page. Move <${name} /> inside <${provider}>, or have it read the optional variant.`,
      );
    }
  }
  return failures.map(message => ({ file: layoutFile, line: 1, message }));
}
