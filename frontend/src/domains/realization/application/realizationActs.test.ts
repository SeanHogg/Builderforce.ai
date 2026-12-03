import { beforeEach, describe, expect, it, vi } from 'vitest';
import { runCardAct } from '@/domains/canvas/application/CardAct';
import type { CanvasObject, CreationObjectKind } from '@/domains/canvas/domain/canvasObject';
import { buildRealizationAct, REALIZATION_CARD_ACTS } from './realizationActs';

const { build } = vi.hoisted(() => ({ build: vi.fn() }));
vi.mock('@/lib/realizationApi', () => ({ realizationApi: { build } }));

const t = (key: string, values?: Record<string, string | number>) => (values ? `${key}:${JSON.stringify(values)}` : key);

function website(data: Record<string, unknown> = {}): CanvasObject {
  return { id: 'site', type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'website' as CreationObjectKind, title: 'Phone line', ...data } };
}

const run = (object: CanvasObject) =>
  buildRealizationAct.run({ object, action: 'build', t, board: { objects: [object], create: () => object } });

const runOnBoard = (object: CanvasObject, persistence: 'server' | 'local') =>
  runCardAct(REALIZATION_CARD_ACTS, { objectId: object.id, action: 'build', board: { objects: [object], create: () => object }, persistence, t });

describe('buildRealizationAct', () => {
  beforeEach(() => { build.mockReset(); });

  it('refuses a website that stands for no realization without calling the server', async () => {
    const outcome = await run(website());
    expect(outcome).toEqual({ notice: 'noticeRealizationNotLinked' });
    expect(build).not.toHaveBeenCalled();
  });

  it('builds the linked realization and stamps the result onto the card', async () => {
    build.mockResolvedValue({ realization: null, result: { liveUrl: 'https://live.example', ingressUrl: null } });
    const outcome = await run(website({ realizationId: 'r1' }));
    expect(build).toHaveBeenCalledWith('r1');
    expect(outcome.patch).toMatchObject({ realizationBuiltAt: expect.any(String), realizationUrl: 'https://live.example' });
    expect(outcome.notice).toBe('noticeRealizationBuilt:{"url":"https://live.example"}');
  });

  it('says the address is still coming when the build returns none', async () => {
    build.mockResolvedValue({ realization: null, result: { liveUrl: null, ingressUrl: null } });
    const outcome = await run(website({ realizationId: 'r1' }));
    expect(outcome.patch).not.toHaveProperty('realizationUrl');
    expect(outcome.notice).toBe('noticeRealizationBuiltNoUrl');
  });

  it('surfaces a build failure as the notice through the runner', async () => {
    build.mockImplementation(async () => { throw new Error('Publishing is not configured'); });
    expect(await runOnBoard(website({ realizationId: 'r1' }), 'server')).toEqual({ notice: 'Publishing is not configured' });
  });

  it('asks for an account on a local draft board before calling anything', async () => {
    expect(await runOnBoard(website({ realizationId: 'r1' }), 'local')).toEqual({ notice: 'noticeRealizationBuildNeedsAccount' });
    expect(build).not.toHaveBeenCalled();
  });
});
