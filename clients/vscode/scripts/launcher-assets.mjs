import { existsSync, readFileSync, copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Ship the package's launcher and bind its browser lifetime to the IDE owner. Returns the directory the files came from. */
export function writeIdeLauncherAssets(target) {
  const server = fileURLToPath(import.meta.resolve('@seanhogg/builderforce-webcontainers/launcher/server'));
  const dist = resolve(dirname(server), '..', '..');
  mkdirSync(join(target, 'launcher'), { recursive: true });
  for (const name of ['assets.js', 'launcher/index.html', 'launcher/page.js', 'launcher/launcher.css', 'launcher/brand-mark.png']) {
    const source = join(dist, name);
    if (!existsSync(source)) throw new Error(`Missing pinned launcher asset ${source}`);
    copyFileSync(source, join(target, name));
  }
  const page = join(target, 'launcher/page.js');
  const lifetime = readFileSync(new URL('./launcher-lifetime.js', import.meta.url), 'utf8');
  writeFileSync(page, lifetime + '\n' + readFileSync(page, 'utf8'));
  writeFileSync(join(target, 'package.json'), JSON.stringify({ type: 'module' }) + '\n');
  return dist;
}
