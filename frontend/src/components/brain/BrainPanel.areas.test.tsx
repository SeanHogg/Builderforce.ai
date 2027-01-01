import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import { Avatar } from '@seanhogg/builderforce-brain-ui';

vi.mock('@/lib/team/useTeamRoster', () => {
  const roster = { members: [{ id: 'w-1', name: 'Ada', area: 'reach' }], loading: false, failed: false };
  return { useTeamRoster: () => roster };
});
vi.mock('../workforce/AssigneeProfilesContext', () => ({ AssigneeProfilesProvider: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock('./hooks/useBrainPanelController', () => ({ useBrainPanelController: () => ({ isPage: true }) }));
vi.mock('./panel/BrainPageLayout', () => ({ BrainPageLayout: () => <div data-testid="chat"><Avatar name="Ada" agentRef="w-1" /></div> }));
vi.mock('./panel/BrainDockedLayout', () => ({ BrainDockedLayout: () => null }));

import { BrainPanel } from './BrainPanel';

it("regression: an agent the workspace made wears its area's colour in the chat, not only on the canvas", () => {
  render(<BrainPanel variant="page" />);
  expect(screen.getByTestId('chat').querySelector('span')!.getAttribute('style')).toContain('--stage-reach');
});
