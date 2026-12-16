import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const requestSignIn = vi.fn();
const choose = vi.fn(async () => undefined);
let workspace: { status: string; choose: typeof choose } = { status: 'ready', choose };
const redirectMounts = vi.fn();

vi.mock('@/lib/auth/useWorkspaceSession', () => ({ useWorkspaceSession: () => workspace }));
vi.mock('@/components/auth/signIn/SignInDialogProvider', () => ({ useSignInDialog: () => ({ requestSignIn }) }));
vi.mock('@/components/auth/WorkspacePicker', () => ({
  WorkspacePicker: ({ onChoose }: { onChoose: (tenant: unknown) => void }) => (
    <button type="button" data-testid="workspace-picker" onClick={() => onChoose({ id: 1 })}>pick</button>
  ),
}));
vi.mock('@/components/creation-canvas/BuildCanvasRedirect', () => ({
  BuildCanvasRedirect: ({ projectRef, onUnresolved }: { projectRef: string; onUnresolved?: () => void }) => {
    redirectMounts(projectRef);
    return <button type="button" data-testid="unresolve" onClick={() => onUnresolved?.()}>unresolve</button>;
  },
}));

import { CanvasBuildRoute } from './CanvasBuildRoute';

describe('CanvasBuildRoute — /create/build/<id>', () => {
  beforeEach(() => {
    requestSignIn.mockClear();
    choose.mockClear();
    redirectMounts.mockClear();
    workspace = { status: 'ready', choose };
  });

  it('regression: signed out, it asks for a sign-in and shows the lead line — no resolver runs', () => {
    workspace = { status: 'signedOut', choose };
    render(<CanvasBuildRoute projectRef="42" />);
    expect(requestSignIn).toHaveBeenCalledTimes(1);
    expect(screen.getByText('canvasLibrary.project.signInLead')).toBeInTheDocument();
    expect(redirectMounts).not.toHaveBeenCalled();
  });

  it('regression: signed in with no workspace chosen, it offers the picker and choosing one is passed through', () => {
    workspace = { status: 'choose', choose };
    render(<CanvasBuildRoute projectRef="42" />);
    fireEvent.click(screen.getByTestId('workspace-picker'));
    expect(choose).toHaveBeenCalledWith({ id: 1 });
    expect(redirectMounts).not.toHaveBeenCalled();
    expect(requestSignIn).not.toHaveBeenCalled();
  });

  it('regression: an unresolved project shows an alert, and retry runs the resolver again', () => {
    render(<CanvasBuildRoute projectRef="42" />);
    expect(screen.getByRole('status')).toHaveTextContent('canvasLibrary.project.loading');
    expect(redirectMounts).toHaveBeenCalledWith('42');

    fireEvent.click(screen.getByTestId('unresolve'));
    expect(screen.getByRole('alert')).toHaveTextContent('canvasLibrary.project.loadFailed');

    redirectMounts.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'canvasLibrary.project.openOnCanvas' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(redirectMounts).toHaveBeenCalledWith('42');
  });
});
