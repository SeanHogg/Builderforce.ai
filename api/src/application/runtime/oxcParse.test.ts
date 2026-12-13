import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { expect, it, vi } from 'vitest';
import { oxcParse } from './oxcParse';

// Workers import compiled Wasm modules. Provide the same module to the real loader in Node.
vi.mock('@oxc-parser/binding-wasm32-wasip1/wasm.wasm', async () => {
  const path = createRequire(import.meta.url).resolve('@oxc-parser/binding-wasm32-wasip1/wasm.wasm');
  const nodeWasm = WebAssembly as typeof WebAssembly & { compile(bytes: Uint8Array): Promise<WebAssembly.Module> };
  return { default: await nodeWasm.compile(new Uint8Array(await readFile(path))) };
});

it('regression: the Worker parser instantiates the published Wasm and returns the parsed program', async () => {
  const parsed = await oxcParse('example.ts', '// note\nexport const value: number = 42;');
  expect(parsed.program).toMatchObject({ type: 'Program', body: [{ type: 'ExportNamedDeclaration' }] });
  expect(parsed.comments).toMatchObject([{ start: 0, end: 7 }]);
  expect(parsed.errors).toEqual([]);
});
