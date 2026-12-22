import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { clearBuildFailures, recordBuildFailure } from '@/lib/buildDiagnostics';
import { declinedRunFailure } from './previewFailure';

vi.mock('@/lib/brain/dockedBrain', () => ({ useDockedBrain: () => null }));

import { PreviewStatus } from './PreviewStatus';

const PROJECT = 8;

describe('PreviewStatus — what kind of stop it says', () => {
  beforeEach(() => clearBuildFailures(PROJECT));
  afterEach(() => cleanup());

  it('regression: a run decline is worded, never shown as its bare code ("runtimeUnavailable")', () => {
    recordBuildFailure(PROJECT, declinedRunFailure('runtimeUnavailable', 'The relay is unreachable.'));
    render(<PreviewStatus state="failed" step={null} projectId={PROJECT} onRetry={vi.fn()} />);

    expect(screen.queryByText('runtimeUnavailable')).toBeNull();
    expect(screen.getByText(/livePreview\.reason\.runtimeUnavailable/)).toBeTruthy();
    // The runtime's own words stay, under the worded reason.
    expect(screen.getByText('The relay is unreachable.')).toBeTruthy();
    expect(screen.getByText(/ide\.workspace\.runtimeFailedTitle/)).toBeTruthy();
    expect(screen.queryByText(/ide\.workspace\.failedHint/)).toBeNull();
  });

  it('regression: a refused install says the packages could not be installed and shows the refusal, not "a change broke the build"', () => {
    const refusal = 'npm error Installing @angular/cli@19.2.27 was refused: the code scanner blocked it';
    recordBuildFailure(PROJECT, {
      source: 'build',
      command: 'application start (install-web)',
      message: 'Exited with code 1.',
      detail: `Exited with code 1.\n\nLast output:\n${refusal}`,
      stage: 'install',
    });
    render(<PreviewStatus state="failed" step={null} projectId={PROJECT} onRetry={vi.fn()} />);

    expect(screen.getByText(refusal)).toBeTruthy();
    expect(screen.getByText(/ide\.workspace\.installFailedTitle/)).toBeTruthy();
    expect(screen.getByText(/ide\.workspace\.installFailedHint/)).toBeTruthy();
    expect(screen.queryByText(/ide\.workspace\.failedTitle/)).toBeNull();
    expect(screen.queryByText(/ide\.workspace\.failedHint/)).toBeNull();
  });

  it('regression: a decline a retry cannot cure (no files) is said by its reason alone — no "try again" hint', () => {
    recordBuildFailure(PROJECT, declinedRunFailure('noFiles'));
    render(<PreviewStatus state="failed" step={null} projectId={PROJECT} onRetry={vi.fn()} />);
    expect(screen.getByText(/livePreview\.reason\.noFiles/)).toBeTruthy();
    expect(screen.queryByText(/ide\.workspace\.runtimeFailedHint/)).toBeNull();
  });

  it('a build failure keeps the build headline', () => {
    recordBuildFailure(PROJECT, { source: 'build', command: 'npm run dev', message: 'SyntaxError: Unexpected token' });
    render(<PreviewStatus state="failed" step={null} projectId={PROJECT} onRetry={vi.fn()} />);
    expect(screen.getByText(/ide\.workspace\.failedTitle/)).toBeTruthy();
    expect(screen.getByText('SyntaxError: Unexpected token')).toBeTruthy();
  });
});
