import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GOOGLE_PRO_IMAGE_MODEL_ID } from '../llm/imageVendors/googleai';
import { GOOGLE_VIDEO_MODEL_ID } from '../llm/videoVendors/googleai';
import { imageCostMillicents, videoCostMillicents } from './mediaCost';

const RETIRED = ['veo-3.1-fast-generate-preview', 'gemini-3-pro-image-preview'];

const SKIPPED_DIRS = new Set(['node_modules', 'generated']);

function sourceFiles(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (!SKIPPED_DIRS.has(name)) sourceFiles(full, out);
    } else if (/\.(ts|tsx|mjs|py)$/.test(name) && !/\.(test|spec)\.[cm]?[tj]sx?$/.test(name)) out.push(full);
  }
  return out;
}

describe('retired Google model ids', () => {
  it('regression: no source references the retired preview ids (Google shut them down)', () => {
    const apiSrc = resolve(__dirname, '../..');
    const root = resolve(apiSrc, '../..');
    const skill = resolve(root, 'agent-runtime/skills/nano-banana-pro');
    const packageSrcs = existsSync(join(root, 'packages'))
      ? readdirSync(join(root, 'packages')).map((name) => join(root, 'packages', name, 'src'))
      : [];
    const roots = [apiSrc, join(root, 'frontend/src'), ...packageSrcs, skill];
    const offenders = roots.flatMap((dir) => sourceFiles(dir)).filter((file) => {
      const text = readFileSync(file, 'utf8');
      return RETIRED.some((id) => text.includes(id));
    });
    expect(offenders).toEqual([]);
  });

  it('regression: the cost table prices the GA ids at Google published rates (checked 2026-12-09)', () => {
    expect(GOOGLE_PRO_IMAGE_MODEL_ID).toBe('gemini-3-pro-image');
    expect(GOOGLE_VIDEO_MODEL_ID).toBe('gemini-omni-1.2-flash');
    expect(imageCostMillicents(GOOGLE_PRO_IMAGE_MODEL_ID, 1)).toBe(13_400); // $0.134
    expect(videoCostMillicents(GOOGLE_VIDEO_MODEL_ID, 1)).toBe(7_000); // ~$0.07/s at 720p
  });
});
