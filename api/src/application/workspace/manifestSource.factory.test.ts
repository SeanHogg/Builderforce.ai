import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(__dirname, '..', '..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}
const rel = (file: string) => relative(SRC, file).split(sep).join('/');
const read = (path: string) => readFileSync(join(SRC, path), 'utf8');

describe('ONE session manifest source factory', () => {
  it('regression: the schedule routes, the canvas agent tool and the scheduled run body all use sessionManifestSourceFor', () => {
    for (const consumer of [
      'presentation/routes/sessionScheduleRoutes.ts',
      'application/canvas/runAgentCanvasTool.ts',
      'application/schedule/scheduledRunBody.ts',
    ]) {
      expect(read(consumer), consumer).toMatch(/sessionManifestSourceFor\(/);
    }
  });

  it('regression: nothing else resolves a session\'s app project to build a manifest source', () => {
    const allowed = new Set([
      'application/workspace/sessionAppProject.ts',
      'application/workspace/manifestSource.ts',
      // The container run spec lists the project's files too, so it resolves the project for itself.
      'application/schedule/workforceRunSpec.ts',
    ]);
    // These need the project itself and read no manifest through it, so they may name it and still may not build a source.
    const projectOnly = new Set([
      // The project a run is recorded and metered under; its org comes from `sessionManifestSourceFor`.
      'application/canvas/agents/runs/sessionAgentRunsFor.ts',
      // The project whose past a board's members may replay.
      'application/worldReplay/replayAccess.ts',
    ]);
    const others = sourceFiles(SRC).map(rel).filter((file) => !allowed.has(file));
    expect(others.filter((file) => /workspaceManifestSource\s*\(/.test(read(file)))).toEqual([]);
    expect(others.filter((file) => !projectOnly.has(file) && /appProjectIdOfSession\s*\(/.test(read(file)))).toEqual([]);
  });
});
