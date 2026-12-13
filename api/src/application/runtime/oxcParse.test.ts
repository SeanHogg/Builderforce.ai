import { identifierRoles } from '@builderforce/code/duplicates';
import { describe, expect, it, vi } from 'vitest';
import { createOxcParse, type WasmParserLoad } from './oxcParse';

const { parseSync } = await import('oxc-parser');

const fakeLoad = (createInstance: WasmParserLoad['createInstance']) => async (): Promise<WasmParserLoad> => ({ createInstance, module: {} as WebAssembly.Module });
const emptyParse = { program: JSON.stringify({ node: { type: 'Program', start: 0, end: 0, body: [] }, fixes: [] }), comments: [], errors: [] };

describe('createOxcParse', () => {
  it('creates one instance for many parses', async () => {
    const createInstance = vi.fn(async () => ({ exports: { parseSync: () => emptyParse } }));
    const parse = createOxcParse(fakeLoad(createInstance));
    await parse('a.ts', '');
    await parse('b.ts', '');
    expect(createInstance).toHaveBeenCalledTimes(1);
  });

  it('regression: a REJECTED load is not cached: the next call retries and the failure reaches the caller', async () => {
    let attempts = 0;
    const load = async (): Promise<WasmParserLoad> => {
      attempts += 1;
      if (attempts === 1) throw new Error('wasm module missing');
      return { createInstance: async () => ({ exports: { parseSync: () => emptyParse } }), module: {} as WebAssembly.Module };
    };
    const parse = createOxcParse(load);
    await expect(parse('a.ts', '')).rejects.toThrow('wasm module missing');
    await expect(parse('a.ts', '')).resolves.toMatchObject({ errors: [] });
    expect(attempts).toBe(2);
  });

  it('regression: a rejected createInstance is not cached either', async () => {
    let attempts = 0;
    const createInstance = async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('out of memory');
      return { exports: { parseSync: () => emptyParse } };
    };
    const parse = createOxcParse(fakeLoad(createInstance));
    await expect(parse('a.ts', '')).rejects.toThrow('out of memory');
    await expect(parse('a.ts', '')).resolves.toBeDefined();
  });
});

describe('the wasm binding agrees with native oxc-parser 0.161.0', () => {
  const FIXTURES: Array<[string, string]> = [
    ['a.ts', 'export class Box<T> { cache: T[] = []; constructor(private n: number) {} get size(): number { return this.cache.length; } }\n// note\nenum E { A = 1 }'],
    ['b.tsx', 'const View = ({ rows }: { rows: Row[] }) => <ul className="l">{rows.map((r) => <li key={r.id}>{`${r.name}: ${r.n}`}</li>)}</ul>; /* done */'],
    ['c.js', "const t = `a${b}c ${`d${e}`}`; // js template\nouter: for (const k of o) { if (k) continue outer; }\nconst re = /x+/g;"],
    ['d.ts', 'const v = <T>{ a: 1 };\nswitch (k) { case A.b: break; }\nf(a: number)'],
  ];

  // The wasm module the Worker imports (vitest aliases it to the same published binary, `test/workerParserWasm.mjs`).
  const wasmParse = async () => {
    const { createInstance } = await import('@oxc-parser/binding-wasm32-wasip1/workerd');
    const wasm = await import('@oxc-parser/binding-wasm32-wasip1/wasm.wasm');
    return createOxcParse(async () => ({ createInstance, module: wasm.default }));
  };

  it.each(FIXTURES)('regression: %s has the same roles, comments and errors from wasm and native', async (path, source) => {
    const parse = await wasmParse();
    const wasm = await parse(path, source);
    const native = parseSync(path, source);
    expect(wasm.comments).toEqual(native.comments);
    expect(wasm.errors.map((e) => e.message)).toEqual(native.errors.map((e) => e.message));
    const [a, b] = [identifierRoles(wasm, source), identifierRoles(native, source)];
    expect([...a.literal].sort((x, y) => x - y)).toEqual([...b.literal].sort((x, y) => x - y));
    expect([...a.binding].sort((x, y) => x - y)).toEqual([...b.binding].sort((x, y) => x - y));
    expect(a.masked).toEqual(b.masked);
    expect(a.comments).toEqual(b.comments);
  });
});
