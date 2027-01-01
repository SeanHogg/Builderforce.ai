import { afterEach, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { SessionAgentRows } from './SessionAgentRows';
import type { PromptOptionsSessionAgents } from './agentsTypes';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
const el = document.createElement('div');
document.body.appendChild(el);
afterEach(() => act(() => root?.unmount()));

function show(patch: Partial<PromptOptionsSessionAgents> = {}) {
  const sessionAgents = {
    assignedTitle: 'In Plan', assignTitle: 'Assign to Plan', assigned: [{ ref: 'seat:finance', name: 'CFO' }], others: [{ ref: 'seat:growth', name: 'CMO', detail: 'Reach' }],
    onOpen: vi.fn(), onAssign: vi.fn(), ...patch,
  };
  const close = vi.fn();
  root = createRoot(el);
  act(() => root!.render(<SessionAgentRows sessionAgents={sessionAgents} close={close} />));
  const row = (name: string) => [...el.querySelectorAll('button')].find((button) => button.textContent?.includes(name))!;
  return { sessionAgents, close, row };
}

it('regression: an agent without a job here is assigned by a press, and one with a job is opened', () => {
  const { sessionAgents, close, row } = show();
  expect([...el.querySelectorAll('[role="group"]')].map((group) => group.getAttribute('aria-label'))).toEqual(['In Plan', 'Assign to Plan']);
  act(() => row('CMO').click());
  expect(sessionAgents.onAssign).toHaveBeenCalledExactlyOnceWith('seat:growth');
  act(() => row('CFO').click());
  expect(sessionAgents.onOpen).toHaveBeenCalledExactlyOnceWith('seat:finance');
  expect(close).toHaveBeenCalledTimes(2);
});

it('regression: two agents of one name are listed by what tells them apart, and keep their own mark', () => {
  const { row } = show({ others: [{ ref: 'w-1', name: 'Ada', label: 'Ada (Idea)' }, { ref: 'w-2', name: 'Ada', label: 'Ada (Reach)' }] });
  expect(row('Ada (Idea)').textContent).toBe('ADAda (Idea)');
  expect(row('Ada (Reach)').textContent).toBe('ADAda (Reach)');
  expect(el.textContent).not.toContain('w-1');
});

it('regression: where nobody can be assigned the group says why, once, in text', () => {
  const { sessionAgents, row } = show({ unavailableReason: 'This session is a draft' });
  expect(row('CMO').disabled).toBe(true);
  const group = row('CMO').closest('[role="group"]')!;
  expect(document.getElementById(group.getAttribute('aria-describedby')!)?.textContent).toBe('This session is a draft');
  expect(el.textContent!.split('This session is a draft')).toHaveLength(2);
  expect(row('CFO').closest('[role="group"]')!.hasAttribute('aria-describedby')).toBe(false);
  act(() => row('CMO').click());
  expect(sessionAgents.onAssign).not.toHaveBeenCalled();
});
