import { cp, copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

function launcherDist() {
  const server = fileURLToPath(import.meta.resolve('@seanhogg/builderforce-webcontainers/launcher/server'));
  return resolve(dirname(server), '..', '..');
}

/** Ship the package's launcher and bind its browser lifetime to the IDE owner. Returns the directory the files came from. */
export async function writeIdeLauncherAssets(target, dist = launcherDist()) {
  const source = join(dist, 'launcher');
  const output = join(target, 'launcher');
  await mkdir(output, { recursive: true });
  const [lifetime, page] = await Promise.all([
    readFile(new URL('./launcher-lifetime.js', import.meta.url), 'utf8'),
    readFile(join(source, 'page.js'), 'utf8'),
  ]);
  await Promise.all([
    copyFile(join(dist, 'assets.js'), join(target, 'assets.js')),
    copyFile(join(source, 'index.html'), join(output, 'index.html')),
    copyFile(join(source, 'launcher.css'), join(output, 'launcher.css')),
    copyFile(join(source, 'brand-mark.png'), join(output, 'brand-mark.png')),
    writeFile(join(output, 'page.js'), lifetime + '\n' + page),
    writeFile(join(target, 'package.json'), JSON.stringify({ type: 'module' }) + '\n'),
    ...(page.includes('./chunks/') ? [cp(join(source, 'chunks'), join(output, 'chunks'), { recursive: true })] : []),
  ]);
  return dist;
}
