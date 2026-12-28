export const SKIP_DIR_NAMES = [
  'node_modules', 'dist', 'out', 'build', '.next', '.git', '.vscode-test', 'coverage', '.claude', '.builderforce',
  // Other ecosystems' unambiguous cache directories (Python bytecode, Cloudflare and Turbo caches).
  '__pycache__', '.wrangler', '.turbo',
];
export const SKIP_FILES = /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|Cargo\.lock|bun\.lockb?)$|\.min\.(js|css)$|\.map$/;
export const SKIP_PATH_PREFIXES = ['clients/vscode/out-integration/', 'clients/vscode/media/webview/', 'frontend/public/runtime-assets/'];
const skipped = new Set(SKIP_DIR_NAMES);
export function excludedPath(path) {
  return path.split('/').some(part => skipped.has(part)) || SKIP_FILES.test(path)
    || SKIP_PATH_PREFIXES.some(prefix => path.startsWith(prefix));
}

/** A linear scan avoids restarting a large counted regex at every source offset. */
export function hasGeneratedLine(text) {
  let start = 0;
  while (text.length - start >= 3000) {
    const end = text.indexOf('\n', start);
    if (end < 0 || end - start >= 3000) return true;
    start = end + 1;
  }
  return false;
}
