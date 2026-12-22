import { describe, expect, it } from 'vitest';
import { isInstallCommand, isInstallOnlyCommand } from './installCommand';
import { previewFailureKind } from '@/components/builder/previewFailure';

describe('isInstallOnlyCommand', () => {
  it('a line that is only a package install', () => {
    for (const line of ['npm install', 'npm ci --no-audit', 'pnpm i', 'yarn install --frozen-lockfile']) {
      expect(isInstallOnlyCommand(line), line).toBe(true);
    }
  });

  it('regression: `npm install && npm run dev` is a dev server, not an install step', () => {
    for (const line of ['npm install && npm run dev', 'npm i || true', 'npm ci; npm start', 'npm install | tee log']) {
      expect(isInstallCommand(line), line).toBe(true);
      expect(isInstallOnlyCommand(line), line).toBe(false);
    }
    expect(previewFailureKind({ command: 'npm install && npm run dev', message: 'Exited with code 1.' })).toBe('build');
  });
});
