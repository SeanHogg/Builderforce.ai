import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../env';

const armSessionSchedule = vi.fn();
vi.mock('./armSessionSchedule', () => ({ armSessionSchedule: (...args: unknown[]) => armSessionSchedule(...args) }));
const reportCaughtError = vi.fn();
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: (...args: unknown[]) => reportCaughtError(...args) }));

const { armAfterBoardSave } = await import('./armObjectSchedules');

const on = { id: 'o1', content: { schedule: { enabled: true, everyMinutes: 15 } } };
const off = { id: 'o1', content: { title: 'x' } };

beforeEach(() => { armSessionSchedule.mockReset(); reportCaughtError.mockReset(); armSessionSchedule.mockResolvedValue({ armed: true, nextRunAt: null }); });

describe('armAfterBoardSave', () => {
  it('regression: a board save that adds an object schedule (an agent tool, or the UI) arms the session alarm', async () => {
    await armAfterBoardSave({} as Env, 's1', [off], [on]);
    expect(armSessionSchedule).toHaveBeenCalledWith({}, 's1');
  });
  it('a save that changed no schedule never touches the alarm', async () => {
    await armAfterBoardSave({} as Env, 's1', [on], [on]);
    await armAfterBoardSave({} as Env, 's1', [off], [off]);
    expect(armSessionSchedule).not.toHaveBeenCalled();
  });
  it('reports an alarm that could not arm instead of failing the save', async () => {
    armSessionSchedule.mockRejectedValue(new Error('do down'));
    await expect(armAfterBoardSave({} as Env, 's1', [off], [on])).resolves.toBeUndefined();
    expect(reportCaughtError).toHaveBeenCalledOnce();
  });
});
