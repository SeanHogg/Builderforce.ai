import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { UNNAMED_SESSION } from '@builderforce/creation-canvas-contract';

vi.mock('@/lib/creationListings', async (original) => ({
  ...(await original<object>()),
  creationListingApi: {
    candidates: async () => ({
      session: { objectId: null, objectKind: null, title: UNNAMED_SESSION, kinds: ['pack'], existingListingId: null },
      objects: [{ objectId: 'o1', objectKind: 'website', title: 'Acme Ops', kinds: ['app'], existingListingId: null }],
      takeRateBps: 0,
    }),
  },
}));
vi.mock('@/components/SlideOutPanel', () => ({ SlideOutPanel: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

import { CanvasPublishPanel } from './CanvasPublishPanel';

it('regression: a board nobody named is offered for sale under the default of the person\'s language', async () => {
  render(<CanvasPublishPanel open onClose={vi.fn()} sessionId="s1" focusObjectId={null} onNotice={vi.fn()} />);
  expect(await screen.findByRole('option', { name: 'creationCanvas.publish.wholeBoard creationCanvas.untitledSession' })).toBeInTheDocument();
  expect(screen.getByRole('option', { name: 'Acme Ops' })).toBeInTheDocument();
  expect(await screen.findByDisplayValue('creationCanvas.untitledSession')).toBeInTheDocument();
});
