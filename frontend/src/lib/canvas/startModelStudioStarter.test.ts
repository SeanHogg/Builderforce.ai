import { beforeEach, describe, expect, it, vi } from 'vitest';
import { projectTypeById, type CanvasModelStudioStarter } from '@builderforce/ide-templates/project-types';

const { createProject } = vi.hoisted(() => ({ createProject: vi.fn() }));

vi.mock('@/lib/api', () => ({ createProject }));

import { modelStudioStarterHref, modelStudioStarterProject } from './startModelStudioStarter';

beforeEach(() => {
  createProject.mockReset();
});

describe('modelStudioStarterProject', () => {
  it('opens the project the link names without creating one', async () => {
    await expect(modelStudioStarterProject({ modality: 'finetune' }, 'Improve', 17)).resolves.toBe(17);
    expect(createProject).not.toHaveBeenCalled();
  });

  it('creates a project of the type modality when the link names none', async () => {
    createProject.mockResolvedValue({ id: 42, name: 'Improve' });
    await expect(modelStudioStarterProject(projectTypeById('ai-existing')!, 'Improve an existing model')).resolves.toBe(42);
    expect(createProject).toHaveBeenCalledWith({ name: 'Improve an existing model', modality: 'finetune' });
  });

  it('creates a fine-tuning project on the Optimize tab and reopens the same project', async () => {
    const type = projectTypeById('ai-optimization')!;
    const starter = type.canvasStarter as CanvasModelStudioStarter;
    expect(starter).toMatchObject({ kind: 'modelStudio', tab: 'optimize' });
    createProject.mockResolvedValue({ id: 17 });
    const id = await modelStudioStarterProject(type, 'Optimize a model');
    expect(createProject).toHaveBeenCalledWith({ name: 'Optimize a model', modality: 'finetune' });
    expect(modelStudioStarterHref(starter, id)).toBe('/create/new?starter=ai-optimization&projectId=17');
    await expect(modelStudioStarterProject(type, 'Optimize a model', id)).resolves.toBe(17);
    expect(createProject).toHaveBeenCalledTimes(1);
  });

  it('reports a refused create to the caller instead of opening an empty Studio', async () => {
    createProject.mockRejectedValue(new Error('no workspace'));
    await expect(modelStudioStarterProject({ modality: 'evermind' }, 'Scratch')).rejects.toThrow('no workspace');
  });
});

describe('modelStudioStarterHref', () => {
  it('regression: pins the project on the starter link so a reload does not create a second project', () => {
    const starter = projectTypeById('ai-scratch')!.canvasStarter as CanvasModelStudioStarter;
    expect(modelStudioStarterHref(starter, 9)).toBe('/create/new?starter=ai-scratch&projectId=9');
  });
});
