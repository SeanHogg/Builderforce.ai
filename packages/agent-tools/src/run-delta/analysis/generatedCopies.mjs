// Mirror targets of protocol-gen-swift.ts and copy-bfi-threads.mjs.
// Keep the originals in duplicate analysis and both files in other checks.
const copies = new Map([
  ['apps/macos/Sources/BuilderforceProtocol/GatewayModels.swift', 'apps/shared/BuilderforceKit/Sources/BuilderforceProtocol/GatewayModels.swift'],
  ['frontend/public/bfi-threads/bfi_web.js', 'packages/bfi-web/threads/bfi_web.js'],
]);

export const isGeneratedCopy = path => copies.has(path);

export function generatedCopyStatus(texts) {
  const normalized = path => texts.get(path).replaceAll('\r\n', '\n');
  const result = [];
  for (const [path, source] of copies) {
    if (!texts.has(path)) continue;
    const status = !texts.has(source) ? 'source outside snapshot'
      : normalized(path) === normalized(source) ? 'matches' : 'differs';
    result.push({ path, source, status });
  }
  return result;
}
