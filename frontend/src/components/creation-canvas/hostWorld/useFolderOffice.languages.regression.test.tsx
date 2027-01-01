// @vitest-environment jsdom
/** The folder's office is offered in the words of the person's language, and what is added says nothing in any one of them. */
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { roomLayoutDesign } from '@builderforce/creation-canvas-contract';
import { WorldNoticeRow } from '@builderforce/knowledge-graph-view';
import de from '@/i18n/messages/de.json';
import en from '@/i18n/messages/en.json';

const shown = vi.hoisted(() => ({ messages: {} as Record<string, unknown> }));
vi.mock('next-intl', async (importOriginal) => {
  const { realCatalogTranslator } = await import('@/test/realCatalogTranslations');
  return { ...(await importOriginal<typeof import('next-intl')>()), useTranslations: (namespace?: string) => realCatalogTranslator(shown.messages)(namespace) };
});

import { CanvasBoardBridgeProvider, type CanvasBoardBridge } from '../canvasBoardBridge';
import { hostOffice } from '../testing/hostWorldPorts';
import { useFolderOffice } from './useFolderOffice';

afterEach(cleanup);

const office = hostOffice({ readFolder: async () => ({ choices: [{ kind: 'office' as const, design: roomLayoutDesign('kitchen') }], unread: [], settled: false }) });
function Offer() {
  const { world } = useFolderOffice(office);
  return world && <WorldNoticeRow notice={world} />;
}

it.each([['en', en, 'Add this folder’s office to Launch'], ['de', de, 'Büro dieses Ordners zu Launch hinzufügen']] as const)('regression: the offer names the session in %s', async (_language, messages, label) => {
  shown.messages = messages as Record<string, unknown>;
  const add = vi.fn((_kind: string, _fields: object) => 'room-9');
  const bridge = { sessionId: 's1', title: 'Launch', persistence: 'server', settled: true, objects: [], edits: { add, patch: vi.fn(), remove: vi.fn() }, agentNodes: [] } as unknown as CanvasBoardBridge;
  render(<CanvasBoardBridgeProvider value={bridge}><Offer /></CanvasBoardBridgeProvider>);
  const press = await screen.findByRole('button', { name: label });
  act(() => press.click());
  expect(add.mock.calls[0]![1]).toMatchObject({ title: '' });
});
