import { describe, expect, it } from 'vitest';
import { composeKit } from './compose';

/**
 * regression: the Angular starter's seeded `package-lock.json` was resolved under npm `overrides` (semver ^7.8.6, and
 * `@angular/build`'s vite ^6.4.6) that its generated package.json did not declare — so `npm ci` could reject the lock as out of
 * sync and the next `npm install --package-lock-only` would resolve the vulnerable versions back.
 */
describe('angular starter overrides', () => {
  const { files } = composeKit('angular-node');
  const pkg = JSON.parse(files['web/package.json']!);
  const lock = JSON.parse(files['web/package-lock.json']!);

  it('regression: the generated package.json declares the overrides the lock was resolved under', () => {
    expect(pkg.overrides).toEqual({ semver: '^7.8.6', '@angular/build': { vite: '^6.4.6' } });
  });

  it('regression: the seeded lock resolves semver and vite at or above those floors', () => {
    const [semverMajor, semverMinor, semverPatch] = String(lock.packages['node_modules/semver'].version).split('.').map(Number);
    expect(semverMajor).toBe(7);
    expect(semverMinor! * 1000 + semverPatch!).toBeGreaterThanOrEqual(8 * 1000 + 6);
    const [viteMajor, viteMinor, vitePatch] = String(lock.packages['node_modules/vite'].version).split('.').map(Number);
    expect(viteMajor).toBe(6);
    expect(viteMinor! * 1000 + vitePatch!).toBeGreaterThanOrEqual(4 * 1000 + 6);
  });
});
