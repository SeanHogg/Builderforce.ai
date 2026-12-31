/**
 * Runs the packed CLI of this folder beside a normal install: its own data folder, port and token. Everything it keeps is
 * in `data`, so deleting the folder removes it. The first start writes the config, with a token made on this machine.
 * It answers nobody until `bf-test number +49...` has named the one phone that may write to it.
 */
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = 19789;
const folder = dirname(fileURLToPath(import.meta.url));
const data = join(folder, 'data');
const configFile = join(data, 'builderforce.json');
const cli = join(folder, 'node_modules', '@seanhogg', 'builderforce-agents', 'builderforce.mjs');
const args = process.argv.slice(2);

const save = (config) => writeFileSync(configFile, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
function stop(message) {
  console.error(message);
  process.exit(1);
}

if (!existsSync(configFile)) {
  mkdirSync(data, { recursive: true });
  save({
    gateway: { mode: 'local', bind: 'loopback', port: PORT, auth: { mode: 'token', token: randomBytes(24).toString('hex') } },
    channels: { whatsapp: { dmPolicy: 'disabled', groupPolicy: 'disabled', allowFrom: [] } },
  });
}
const config = JSON.parse(readFileSync(configFile, 'utf8'));
const whatsapp = config.channels.whatsapp;

if (args[0] === 'number') {
  const number = args.slice(1).join('').replace(/[\s()-]/g, '');
  if (!/^\+[1-9]\d{6,14}$/.test(number)) stop('Give the number with its country code, for example: bf-test number +4915112345678');
  Object.assign(whatsapp, { dmPolicy: 'allowlist', allowFrom: [number] });
  save(config);
  console.log(`Only ${number} gets answers now (and you, when you write to yourself). Restart bf-test gateway if it is running.`);
  process.exit(0);
}
if (args[0] === 'gateway' && whatsapp.allowFrom.length === 0) {
  stop('Nobody may write to this test yet. First enter the phone you will write from: bf-test number +4915112345678');
}

if (!existsSync(cli)) {
  console.log('Installing (once, a few minutes)...');
  writeFileSync(join(folder, 'package.json'), '{ "private": true, "dependencies": { "@seanhogg/builderforce-agents": "file:builderforce-agents.tgz" } }\n');
  // One string through the shell: npm is a .cmd file on Windows, which cannot be started directly.
  const installed = spawnSync('npm install --ignore-scripts --no-audit --no-fund', { cwd: folder, stdio: 'inherit', shell: true });
  if (installed.status !== 0) stop('npm install failed. Check the internet connection and try again.');
}

const env = {
  ...process.env,
  BUILDERFORCE_AGENTS_PROFILE: 'bf-whatsapp-test',
  BUILDERFORCE_AGENTS_HOME: data,
  BUILDERFORCE_AGENTS_STATE_DIR: data,
  BUILDERFORCE_AGENTS_CONFIG_PATH: configFile,
  BUILDERFORCE_AGENTS_OAUTH_DIR: join(data, 'credentials'),
  BUILDERFORCE_AGENTS_GATEWAY_PORT: String(PORT),
  // The test needs no knowledge index: do not fetch its model, which is large.
  BUILDERFORCE_EMBED_MODEL_DOWNLOAD: '0',
};
// A token or password of the normal install must not replace the one in this folder's config.
delete env.BUILDERFORCE_AGENTS_GATEWAY_TOKEN;
delete env.BUILDERFORCE_AGENTS_GATEWAY_PASSWORD;
process.exit(spawnSync(process.execPath, [cli, ...args], { cwd: folder, stdio: 'inherit', env }).status ?? 1);
