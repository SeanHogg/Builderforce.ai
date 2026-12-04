import { sendWorkspaceCommand, type BottomPanelTab } from '@/lib/workspace/workspaceCommands';
import type { WorkspaceId } from '@/lib/workspace/workspaceId';

/** Bring the App workspace forward and ask it for a bottom-panel tab once it has mounted. */
export function openAppPanel(appId: WorkspaceId, openApp: () => void, panel: BottomPanelTab): void {
  openApp();
  sendWorkspaceCommand(appId, { type: 'showPanel', panel }, { whenReady: true });
}
