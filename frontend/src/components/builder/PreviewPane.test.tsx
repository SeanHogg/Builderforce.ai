// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { RunSession } from '@/lib/runTarget/runTarget';

vi.mock('@/components/workforce/AgentsView', () => ({ AgentsView: ({ projectId }: { projectId: string }) => <div data-testid="agents">{projectId}</div> }));
vi.mock('@/components/PreviewFrame', () => ({ PreviewFrame: ({ url }: { url?: string }) => <div data-testid="frame">{url ?? ''}</div> }));
vi.mock('./usePreviewFreshness', () => ({ usePreviewFreshness: () => ({ updatedAt: null, now: 0 }) }));
vi.mock('./PreviewStatus', () => ({ PreviewStatus: ({ state }: { state: string }) => <div data-testid="status">{state}</div> }));
vi.mock('./PreviewChangeToast', () => ({ PreviewChangeToast: () => null }));

import { PreviewPane } from './PreviewPane';

const session = {} as RunSession;
const edit = { armed: false, arm: vi.fn(), unresolved: false, frameRef: { current: null } } as never;

function pane(props: { url?: string; phase?: 'idle' | 'live' | 'starting'; agentsSession?: RunSession | null }) {
  return render(
    <PreviewPane projectId={7 as never} projectName="kit" url={props.url} phase={props.phase ?? 'live'} step={null} runnable
      onRestart={vi.fn()} edit={edit} framing="frame" agentsSession={props.agentsSession} />,
  );
}

describe('PreviewPane with the run\'s agents', () => {
  it('regression: an agents-only app (no page) shows its Agent World, not a "starting" status that never ends', () => {
    pane({ agentsSession: session });
    expect(screen.getByTestId('agents').textContent).toBe('7');
    expect(screen.queryByTestId('status')).toBeNull();
    expect(screen.queryByTestId('frame')).toBeNull();
  });

  it('an app with a page shows the page, and "Agents" switches to the Agent World and back', () => {
    pane({ url: 'https://p.example/', agentsSession: session });
    expect(screen.getByTestId('frame')).toBeTruthy();
    const toggle = screen.getByRole('button', { pressed: false, name: /agentWorkforce.tab/ });
    fireEvent.click(toggle);
    expect(screen.getByTestId('agents')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { pressed: true, name: /agentWorkforce.tab/ }));
    expect(screen.getByTestId('frame')).toBeTruthy();
  });

  it('no agents: unchanged — a page frame, no Agents button', () => {
    pane({ url: 'https://p.example/' });
    expect(screen.getByTestId('frame')).toBeTruthy();
    expect(screen.queryByTestId('agents')).toBeNull();
    expect(screen.queryByRole('button', { name: /agentWorkforce.tab/ })).toBeNull();
  });
});
