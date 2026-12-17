/**
 * A tiny loopback static server for the harness's pages, backed by node:http.
 *
 * The inference page and worker use browser bundles so CommonJS dependencies load as
 * they do in the product. Other harness files are served directly with bare specifiers
 * rewritten to loopback URLs. Wasm assets keep the URL of their package module.
 *
 *   GET /page/<name>      -> an HTML shell loading /pages/<name>.mjs
 *   GET /pages/<file>     -> a harness page module
 *   GET /@fs/<abs path>   -> a file under an allowed root (a CommonJS file is bundled to ESM, see cjsInterop.ts;
 *                            an extensionless path redirects to its `.js` file or directory index)
 */
import { buildSync, transformSync } from 'esbuild';
import { createServer, type Server } from 'node:http';
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve as resolvePath, sep } from 'node:path';
import type { AddressInfo } from 'node:net';
import { commonJsAsEsm, isCommonJs } from './cjsInterop';
import { rewriteSpecifiers } from './rewrite';
import { createResolver, extensionlessTarget, fromFsUrl, toFsUrl, type Resolver } from './resolve';

export interface ModuleServerOptions {
  pagesDir: string;
  /** Directories files may be served from; nothing outside is readable. */
  roots: readonly string[];
  /** Extra directories to look for packages in, after the importing file's own. */
  alsoLookIn: readonly string[];
  /** Source-only packages (never built, no `dist`): specifier -> the TypeScript file it is. Served transformed to JavaScript. */
  sourcePackages?: Readonly<Record<string, string>>;
}

export interface ModuleServer {
  origin: string;
  close(): Promise<void>;
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.ts': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.map': 'application/json',
  '.css': 'text/css; charset=utf-8',
};

const SCRIPT = new Set(['.js', '.mjs', '.ts']);

/** The JavaScript a served file is: a `.ts` file is type-stripped on the fly, anything else is served as written. */
export function scriptSource(extension: string, source: string): string {
  return extension === '.ts' ? transformSync(source, { loader: 'ts', format: 'esm', target: 'es2022' }).code : source;
}

export const pageShell = (name: string): string =>
  `<!doctype html><meta charset="utf-8"><title>perf ${name}</title><script type="module">
window.addEventListener('error', (e) => { window.perfError = window.perfError || String(e.message || e.error); });
window.addEventListener('unhandledrejection', (e) => { window.perfError = window.perfError || String(e.reason && e.reason.message || e.reason); });
import('/pages/${name}.mjs').catch((e) => { window.perfError = String(e && e.message || e); });
</script>`;

/** True when `file` is `root` or inside it (real paths, so a symlink cannot escape). */
export function isInside(file: string, roots: readonly string[]): boolean {
  return roots.some((root) => file === root || file.startsWith(root.endsWith(sep) ? root : root + sep));
}

export async function startModuleServer(options: ModuleServerOptions): Promise<ModuleServer> {
  const roots = options.roots.map((root) => realpathSync(root));
  const pagesDir = realpathSync(options.pagesDir);
  const resolver: Resolver = createResolver(options.alsoLookIn, options.sourcePackages);

  const inferenceBundles = new Map<string, string>();
  const commonJsBundles = new Map<string, string>();

  function inferencePage(name: string): string {
    const cached = inferenceBundles.get(name);
    if (cached !== undefined) return cached;
    const assetModule = '@seanhogg/bfi-web/wasm-url';
    const assetUrl = resolver(assetModule, pagesDir);
    if (!assetUrl) throw new Error(`Cannot resolve ${assetModule}`);
    const result = buildSync({
      entryPoints: [join(pagesDir, name)], bundle: true, format: 'esm', platform: 'browser',
      write: false, nodePaths: options.alsoLookIn.map(dir => join(dir, 'node_modules')),
      define: { 'process.env.NODE_ENV': '"production"' },
      alias: { [assetModule]: assetUrl }, external: [assetUrl],
    });
    const source = result.outputFiles[0]!.text;
    inferenceBundles.set(name, source);
    return source;
  }

  type Served = { status: number; type: string; body: Buffer | string; location?: string };

  function serveFile(file: string): Served {
    // A redirect, not the file itself: the browser resolves the module's own relative imports against the final URL.
    const target = extensionlessTarget(file);
    if (target !== undefined) {
      const realTarget = realpathSync(target);
      if (!isInside(realTarget, [...roots, pagesDir])) return { status: 403, type: 'text/plain', body: 'outside the allowed roots' };
      return { status: 302, type: 'text/plain', body: '', location: toFsUrl(realTarget) };
    }
    if (!existsSync(file) || !statSync(file).isFile()) return { status: 404, type: 'text/plain', body: 'not found' };
    const real = realpathSync(file);
    if (!isInside(real, [...roots, pagesDir])) return { status: 403, type: 'text/plain', body: 'outside the allowed roots' };
    const extension = extname(real);
    const type = MIME[extension] ?? 'application/octet-stream';
    if (!SCRIPT.has(extension)) return { status: 200, type, body: readFileSync(real) };
    const source = readFileSync(real, 'utf8');
    if (extension === '.js' && isCommonJs(source)) {
      const bundled = commonJsBundles.get(real) ?? commonJsAsEsm(real);
      commonJsBundles.set(real, bundled);
      return { status: 200, type, body: bundled };
    }
    const importerDir = dirname(real);
    return { status: 200, type, body: rewriteSpecifiers(scriptSource(extension, source), (specifier) => resolver(specifier, importerDir)) };
  }

  const server: Server = createServer((request, response) => {
    const pathname = new URL(request.url ?? '/', 'http://loopback').pathname;
    let result: Served;
    try {
      const page = /^\/page\/([a-z0-9-]+)$/.exec(pathname);
      const harnessFile = /^\/pages\/([A-Za-z0-9._-]+)$/.exec(pathname);
      const fsFile = fromFsUrl(pathname);
      if (page) result = { status: 200, type: MIME['.html']!, body: pageShell(page[1]!) };
      else if (harnessFile && (harnessFile[1] === 'inference.mjs' || harnessFile[1] === 'bfi.worker.mjs')) {
        result = { status: 200, type: MIME['.mjs']!, body: inferencePage(harnessFile[1]) };
      } else if (harnessFile) result = serveFile(join(pagesDir, harnessFile[1]!));
      else if (fsFile !== undefined) result = serveFile(resolvePath(fsFile));
      else result = { status: 404, type: 'text/plain', body: 'not found' };
    } catch (error) {
      result = { status: 500, type: 'text/plain', body: error instanceof Error ? error.message : String(error) };
    }
    response.writeHead(result.status, { 'content-type': result.type, 'cache-control': 'no-store', ...(result.location ? { location: result.location } : {}) });
    response.end(result.body);
  });

  await new Promise<void>((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  const { port } = server.address() as AddressInfo;
  return {
    origin: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolveClose) => server.close(() => resolveClose())),
  };
}
