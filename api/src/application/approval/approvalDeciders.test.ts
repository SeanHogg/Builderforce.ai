/** Who may decide which approval: a board's editors decide its agents' changes, and every other kind is a manager's. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CANVAS_EDIT_ACTION } from '../../domain/approval/canvasEditApproval';

const { requireSessionRole, memberHasPermission } = vi.hoisted(() => ({ requireSessionRole: vi.fn(), memberHasPermission: vi.fn() }));
vi.mock('../creation/sessionAccess', () => ({ requireSessionRole }));
vi.mock('../rbac/effectivePermissions', () => ({ memberHasPermission }));

import { decidableBy, decisionRefusal, type DecisionRequest } from './approvalDeciders';

const metadata = JSON.stringify({ sessionId: 's1', agentRef: 'agent-1', tool: 'canvas.objects.update', args: {}, objectIds: ['o1'], creates: false, callKey: 'k' });
const member = { userId: 'eddie', role: 'contributor', isManager: false };
const manager = { userId: 'boss', role: 'manager', isManager: true };
const ask = (over: Partial<DecisionRequest> = {}) =>
  decisionRefusal({} as never, {} as never, { tenantId: 7, approval: { actionType: CANVAS_EDIT_ACTION, metadata }, status: 'approved', actor: member, ...over });

beforeEach(() => {
  memberHasPermission.mockReset().mockResolvedValue(true);
  requireSessionRole.mockReset().mockResolvedValue({ role: 'editor', session: { id: 's1', tenantId: 7 } });
});

describe('an agent\'s change to a board', () => {
  it('regression: is decided by an editor of that board, whatever their workspace role', async () => {
    expect(await ask()).toBeNull();
    expect(await ask({ status: 'rejected' })).toBeNull();
    expect(requireSessionRole).toHaveBeenCalledWith({}, 's1', 7, 'eddie', 'editor', {});
  });

  it('regression: is not decided by somebody who may only view the board', async () => {
    requireSessionRole.mockResolvedValue(null);
    expect(await ask()).toMatchObject({ error: expect.stringMatching(/editor of this session/) });
    expect(await ask({ actor: { ...member, role: 'developer' } })).toMatchObject({ error: expect.stringMatching(/editor of this session/) });
  });

  it('regression: is not decided from another workspace than the board\'s', async () => {
    requireSessionRole.mockResolvedValue({ role: 'editor', session: { id: 's1', tenantId: 8 } });
    expect(await ask()).not.toBeNull();
  });

  it('regression: is never decided by an agent', async () => {
    expect(await ask({ actor: { ...manager, isAgent: true } })).toMatchObject({ error: expect.stringMatching(/person/) });
    expect(await ask({ actor: { ...manager, userId: 'agent-1' } })).toMatchObject({ error: expect.stringMatching(/person/) });
  });

  it('can still be turned down by a manager who is not on the board', async () => {
    requireSessionRole.mockResolvedValue(null);
    expect(await ask({ actor: manager, status: 'rejected' })).toBeNull();
  });
});

describe('every other kind', () => {
  const approval = { actionType: 'task.execution', metadata };

  it('regression: stays a manager\'s, and a board role counts for nothing', async () => {
    expect(await ask({ approval, actor: { ...member, role: 'developer' } })).toMatchObject({ code: 'role_required', details: { requiredRole: 'manager' } });
    expect(await ask({ approval })).toMatchObject({ code: 'role_required', details: { requiredRole: 'developer' } });
    expect(await ask({ approval, actor: manager })).toBeNull();
    expect(requireSessionRole).not.toHaveBeenCalled();
    memberHasPermission.mockResolvedValue(false);
    expect(await ask({ approval, actor: manager })).toMatchObject({ error: expect.stringMatching(/permission/) });
  });

  it('a question is answered by a developer, not by less', async () => {
    expect(await ask({ approval, status: 'answered', actor: { ...member, role: 'developer' } })).toBeNull();
    expect(await ask({ approval, status: 'answered' })).toMatchObject({ details: { requiredRole: 'developer' } });
  });
});

describe('the requests somebody may decide', () => {
  const row = (id: string, kind: string, actionType = 'governance.tool_call') => ({ id, kind, actionType, metadata });
  const rows = [row('gate-1', 'approval'), row('gate-2', 'approval'), row('asks', 'question')];
  const idsFor = async (actor: DecisionRequest['actor'], list = rows) => (await decidableBy({} as never, {} as never, 7, actor, list)).map(({ id }) => id);

  it('regression: are the ones the decision itself would accept, by role', async () => {
    expect(await idsFor(member)).toEqual([]);
    expect(await idsFor({ ...member, role: 'developer' })).toEqual(['asks']);
    expect(await idsFor(manager)).toEqual(['gate-1', 'gate-2', 'asks']);
    memberHasPermission.mockResolvedValue(false);
    expect(await idsFor(manager)).toEqual(['asks']);
  });

  it('regression: ask the workspace rule once per kind of request, and a board\'s rule for each change', async () => {
    await idsFor(manager);
    expect(memberHasPermission).toHaveBeenCalledTimes(1);
    expect(await idsFor(member, [row('c1', 'approval', CANVAS_EDIT_ACTION), row('c2', 'approval', CANVAS_EDIT_ACTION)])).toEqual(['c1', 'c2']);
    expect(requireSessionRole).toHaveBeenCalledTimes(2);
  });
});
