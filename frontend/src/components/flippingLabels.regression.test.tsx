// @vitest-environment jsdom
/**
 * A button either keeps one name and says whether it is pressed, or changes its name and does not: "Unlock, toggle button, pressed"
 * tells a screen reader the opposite of what pressing it does. In an icon row `IconBar` holds the rule (`onLabel`); these are the
 * buttons drawn without one.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

import { CanvasSessionActions } from './creation-canvas/CanvasSessionActions';
import PasswordInput from './PasswordInput';

/** Each file, and the state its button's name changes with. */
const FLIPS: readonly (readonly [file: string, ...states: string[]])[] = [
  ['src/app/marketplace/MarketplaceGigsSection.tsx', 'savedIds.has(j.id)'],
  ['src/components/AgentHostChannelsContent.tsx', 'ch.enabled'],
  ['src/components/ReadAloud.tsx', 'reading.speaking'],
  ['src/components/agent-ops/agentOpsDescriptors.tsx', 'picked'],
  ['src/components/brain/GuestRoomBar.tsx', 'meetingOn'],
  ['src/components/brain/GuestRoomMeeting.tsx', 'media.micOn', 'media.camOn'],
  ['src/components/builder/PreviewToolbar.tsx', 'chrome.armed'],
  ['src/components/ceremony/CeremonyStage.tsx', 'camerasOn'],
  ['src/components/ceremony/CeremonyTaskCard.tsx', 'isPicked'],
  ['src/components/creation-canvas/CanvasComposer.tsx', 'dockedPreference'],
  ['src/components/creation-canvas/CanvasFullscreenAction.tsx', 'fullscreen.active'],
  ['src/components/creation-canvas/CanvasNodePanel.tsx', 'expanded'],
  ['src/components/creation-canvas/TimingFields.tsx', 'schedule.enabled', 'schedule.weekdaysOnly === true'],
  ['src/components/creation-canvas/animation/AnimationToolbar.tsx', 'playing'],
  ['src/components/creation-canvas/bodies/DashboardBody.tsx', 'editing'],
  ['src/components/creation-canvas/bodies/DocumentBody.tsx', 'editing'],
  ['src/components/creation-canvas/cad/CadLayersPanel.tsx', 'layer.visible', 'layer.locked'],
  ['src/components/creation-sessions/SessionScheduleSettings.tsx', 'draft.enabled'],
  ['src/components/freelance/JobAlertsPanel.tsx', 'alert.enabled'],
  ['src/components/insights/widgets/saasWidgets.tsx', 'asTable'],
  ['src/components/live/LiveBar.tsx', 'live.micOn', 'live.camOn', 'live.sharing', 'live.presentMode', 'live.recording'],
  ['src/components/preview/LivePreviewPanel.tsx', 'showLogs'],
  ['src/components/talent/ShortlistToggle.tsx', 'saved'],
  ['src/components/talent/TalentRecommendations.tsx', 'shortlisted.has(match.freelancerUserId)'],
  ['src/components/video/MediaControls.tsx', '!on'],
  ['src/components/widgets/PinButton.tsx', 'pinned'],
  ['../packages/brain-ui/src/composer/ComposerTrailingButton.tsx', 'dictation.recording'],
  ['../packages/brain-ui/src/evermind/EvermindConsole.tsx', 'on'],
  ['../packages/brain-ui/src/surface/SurfaceHeader.tsx', 'history.open'],
  ['../packages/brain-ui/src/translation/TranslatableText.tsx', 'original'],
  ['../packages/knowledge-graph-view/src/surface/transit/StationCard.tsx', 'card.unfolded'],
  ['../clients/vscode/webview/src/chat/VsCodeChatHistory.tsx', 'showArchived'],
  ['../clients/vscode/webview/src/visualization/ProjectBoardPlace.tsx', 'hideClosed'],
];

describe('a button whose name changes with its state', () => {
  it.each(FLIPS)('regression: %s does not also say it is pressed', (file, ...states) => {
    const source = readFileSync(resolve(process.cwd(), file), 'utf8');
    for (const state of states) expect(source).not.toContain(`pressed={${state}}`);
  });

  it('regression: Show password becomes Hide password, and neither is pressed', () => {
    render(<PasswordInput id="password" autoComplete="current-password" value="secret" onChange={vi.fn()} />);
    const toggle = screen.getByRole('button', { name: 'Show password' });
    expect(toggle).not.toHaveAttribute('aria-pressed');
    fireEvent.click(toggle);
    expect(screen.getByRole('button', { name: 'Hide password' })).not.toHaveAttribute('aria-pressed');
  });

  it('regression: a session action that is on is lit under its new name, and not pressed', () => {
    const handlers = { fullscreen: { run: vi.fn(), active: true }, present: { run: vi.fn(), active: false } };
    render(<CanvasSessionActions handlers={handlers as never} variant="bar" surface="room" />);
    const exit = screen.getByRole('button', { name: 'Exit full screen' });
    expect(exit).toHaveAttribute('data-on', 'true');
    expect(exit).not.toHaveAttribute('aria-pressed');
    expect(screen.getByRole('button', { name: 'Present' })).not.toHaveAttribute('data-on');
  });
});
