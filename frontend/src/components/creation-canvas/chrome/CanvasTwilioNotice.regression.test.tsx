// @vitest-environment jsdom
/** regression: Twilio's setup is a notice under the header, with the World on screen and without it; it had been left in a menu. */
import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { TestTopChrome } from '../testing/topChrome';
import { CanvasTwilioNotice } from './CanvasTwilioNotice';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));
vi.mock('../TwilioCanvasSetup', () => ({ TwilioCanvasSetup: ({ active }: { active: boolean }) => (active ? <p data-testid="twilio" /> : null) }));

const sends = [{ id: 'w', data: { kind: 'workflow', title: 'Call', steps: [{ connector: 'twilio-voice' }] } }];
const show = (worldTools: boolean, nodes: unknown[], twilioPromptSelected: boolean) => render(
  <CanvasTestValues board={{ nodes } as never} boardState={{ twilioPromptSelected } as never}>
    <TestTopChrome worldTools={worldTools} surface={worldTools ? 'room' : 'page'} setup={<CanvasTwilioNotice />} />
  </CanvasTestValues>,
);

it.each([[true], [false]])('regression: a board that sends through Twilio, or a Twilio prompt, shows it (World on stage: %s)', (worldTools) => {
  const board = show(worldTools, sends, false);
  expect(screen.getByTestId('canvas-header')).toContainElement(screen.getByTestId('twilio'));
  board.unmount();
  const prompt = show(worldTools, [], true);
  expect(screen.getAllByTestId('twilio')).toHaveLength(1);
  prompt.unmount();
  show(worldTools, [], false);
  expect(screen.queryByTestId('twilio')).toBeNull();
});
