import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { realpathSync, statSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { rerunWithTsx } from './lib/rerunWithTsx.mjs';

const { values } = parseArgs({ options: { root: { type: 'string' } } });
if (!values.root) throw new Error('Provide --root <workspace directory>');
process.env.TSX_TSCONFIG_PATH = fileURLToPath(new URL('../packages/agent-tools/tsconfig.json', import.meta.url));
process.env.BF_MCP_LAUNCH_DIR ??= process.cwd();
rerunWithTsx(import.meta.url);
const root = realpathSync(resolve(process.env.BF_MCP_LAUNCH_DIR, values.root));
if (!statSync(root).isDirectory()) throw new Error('Expected a directory');
const { serveLocal } = await import('../packages/agent-tools/src/workspace-mcp/local.ts');
await serveLocal(root);
