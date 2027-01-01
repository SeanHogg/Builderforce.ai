import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { UNNAMED_SESSION } from '@builderforce/creation-canvas-contract';
import type { AdminCreationSession } from '@/lib/adminApi';

const session = (id: string, title: string): AdminCreationSession => ({
  id, title, tenantId: 1, tenantName: 'ws', segmentId: null, status: 'active', revision: 1, creatorEmail: null, objectCount: 0, memberCount: 1,
  createdAt: '2026-12-01T00:00:00Z', lastActivityAt: '2026-12-01T00:00:00Z', invitations: [],
});
vi.mock('@/lib/adminApi', () => ({
  adminApi: { creationSessions: async () => [session('s1', 'Budget'), session('s2', UNNAMED_SESSION)] },
}));

const { default: CreationSessionsPanel } = await import('./CreationSessionsPanel');

it('regression: a session nobody named is listed under the default of the person\'s language, and a named one under its name', async () => {
  render(<CreationSessionsPanel />);
  expect(await screen.findByText('creationCanvas.untitledSession')).toBeInTheDocument();
  expect(screen.getByText('Budget')).toBeInTheDocument();
  expect(screen.queryByText(UNNAMED_SESSION)).toBeNull();
});
