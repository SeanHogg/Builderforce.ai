// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import type { InitData } from '../bridge/vscodeBridge';
import { cleanup, fireEvent, render, screen } from './reactHarness.test-util';

const bridge = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock('../bridge/vscodeBridge', () => ({ post: bridge.post }));
vi.mock('./WorldSections', () => ({ WorldSections: ({ group }: { group: string }) => <p>{`lists:${group}`}</p> }));
vi.mock('../screens/Project360Screen', () => ({ Project360Screen: ({ init }: { init: InitData }) => <p>{`project:${init.project?.id}`}</p> }));

import { InsightsPlace } from './InsightsPlace';

const init = { labels: { 'world.noProject': 'Projekt wählen', 'world.projectPicker': 'Auswählen' } } as unknown as InitData;
afterEach(cleanup);

it('regression: the spend and audit lists show without a project, with the way to choose one', () => {
  const { container } = render(<InsightsPlace init={init} />);
  expect(container.textContent).toContain('lists:health');
  expect(container.textContent).toContain('Projekt wählen');
  fireEvent.click(screen.getByRole('button', { name: 'Auswählen' }));
  expect(bridge.post).toHaveBeenCalledWith('agentWorld.library', { action: 'open' });
});

it('shows the selected project under the same lists', () => {
  const { container } = render(<InsightsPlace init={init} project={{ id: 7, name: 'Seven' }} />);
  expect(container.textContent).toBe('lists:healthproject:7');
});
