import { expect, it } from 'vitest';
import { oxcParse } from './oxcParse';

it('regression: the Worker parser instantiates the published Wasm and returns the parsed program', async () => {
  const parsed = await oxcParse('example.ts', '// note\nexport const value: number = 42;');
  expect(parsed.program).toMatchObject({ type: 'Program', body: [{ type: 'ExportNamedDeclaration' }] });
  expect(parsed.comments).toMatchObject([{ start: 0, end: 7 }]);
  expect(parsed.errors).toEqual([]);
});
