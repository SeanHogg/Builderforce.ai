import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

// Workers import compiled Wasm modules. Provide the same published binary to Vitest in Node.
const path = createRequire(import.meta.url).resolve('@oxc-parser/binding-wasm32-wasip1/wasm.wasm');
export default await WebAssembly.compile(await readFile(path));
