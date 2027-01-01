// @vitest-environment jsdom
/** The World opens uncovered (mockup: the side panel starts closed); a link that names a chat or an agent opens the panel on it. */
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { encodeViewSpec, type ViewSpec } from '@builderforce/agent-tools/knowledge';
import { KNOWLEDGE_VIEW_PARAM } from '@/lib/knowledge/knowledgeChipRoute';

const link = vi.hoisted(() => ({ query: '' }));

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(link.query) }));
vi.mock('@/lib/team/useTeamRoster', async () => (await import('@/test/emptyTeamRoster')).emptyTeamRosterMock());
vi.mock('@/lib/knowledge/useAgentWorldCopy', async () => {
  const copy = (await import('@/i18n/messages/en.json')).default.agentWorldShell;
  return { useAgentWorldCopy: () => copy };
});

import { CanvasWorldSurface } from './CanvasWorldSurface';

const VIEW: ViewSpec = { title: 'Shared view', view: 'transit', pieces: [] };

function openedBy(spec: ViewSpec): string | null {
  link.query = new URLSearchParams({ [KNOWLEDGE_VIEW_PARAM]: encodeViewSpec(spec) }).toString();
  render(<CanvasWorldSurface projectId={null} />);
  return screen.getByTestId('agent-world-drawer').getAttribute('data-open');
}

afterEach(() => { link.query = ''; sessionStorage.clear(); });

describe('CanvasWorldSurface opened from a shared link', () => {
  it('regression: a link that names a chat opens the panel', () => {
    expect(openedBy({ ...VIEW, chat: 'chat-1' })).toBe('true');
  });

  it('regression: a link that names an agent opens the panel', () => {
    expect(openedBy({ ...VIEW, agents: { focus: 'ada' } })).toBe('true');
  });

  it('regression: a link that names neither leaves the World uncovered', () => {
    expect(openedBy(VIEW)).toBe('false');
  });
});
