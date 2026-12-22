import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listRepoFiles } from './lib/repoFiles.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const ts = createRequire(join(root, 'frontend/package.json'))('typescript');
const files = listRepoFiles(root, { pathspecs: ['*package.json'] }).filter(file => /(^|\/)package\.json$/.test(file));
if (!files.length) throw new Error('No package manifests found');
for (const file of files) {
  const text = readFileSync(join(root, file), 'utf8');
  const source = ts.parseJsonText(file, text);
  function visit(node) {
    if (ts.isObjectLiteralExpression(node)) {
      const seen = new Map();
      for (const property of node.properties) {
        if (!property.name || !ts.isStringLiteral(property.name)) continue;
        const key = property.name.text;
        const line = source.getLineAndCharacterOfPosition(property.name.getStart(source)).line + 1;
        if (seen.has(key)) {
          console.error(file, line, 'duplicate key', JSON.stringify(key), 'first defined at', seen.get(key));
          process.exitCode = 1;
        } else seen.set(key, line);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}
console.log('Checked package manifests', files.length);
