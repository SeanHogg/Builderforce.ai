import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export function shouldStage(name, latest, log) {
  if (log.includes('OIDC permission denied for this action')) return true;
  if (latest || name !== '@seanhogg/builderforce-agent-tools') return false;
  const put = 'npm error 404 Not Found - PUT https://registry.npmjs.org/' + name.replace('/', '%2f') + ' - ';
  return /^npm error code E404\r?$/m.test(log) && log.split('\n').some(line => line.startsWith(put));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [name, latest, file] = process.argv.slice(2);
  process.exitCode = shouldStage(name, latest, readFileSync(file, 'utf8')) ? 0 : 1;
}
