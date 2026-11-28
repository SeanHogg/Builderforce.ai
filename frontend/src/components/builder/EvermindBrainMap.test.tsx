import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { EvermindRegionKey } from '@/lib/evermindRegions';
import { EvermindBrainMap } from './EvermindBrainMap';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));
vi.mock('@/lib/canRenderWebgl', () => ({ canRenderWebgl: () => false }));

it('lets users select and clear a memory region when WebGL is unavailable', () => {
  function MapWithSelection() {
    const [selectedRegion, setSelectedRegion] = useState<EvermindRegionKey | null>(null);
    return <EvermindBrainMap data={null} loaded error={false} onReload={() => {}}
      selectedRegion={selectedRegion} onSelectRegion={setSelectedRegion} />;
  }

  const { container } = render(<MapWithSelection />);
  expect(container.querySelector('canvas')).toBeNull();
  const hippocampus = screen.getByRole('button', { name: /hippocampus/i });
  expect(hippocampus).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(hippocampus);
  expect(hippocampus).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(hippocampus);
  expect(hippocampus).toHaveAttribute('aria-pressed', 'false');
});
