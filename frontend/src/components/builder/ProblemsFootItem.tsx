// No `'use client'`: imported only by client components, so it is already on the client side of the boundary.

import { sendWorkspaceCommand } from '@/lib/workspace/workspaceCommands';
import type { WorkspaceId } from '@/lib/workspace/workspaceId';
import { ProblemsStatusItem } from './WorkspaceStatusItems';
import { useBuildFailures } from './useBuildFailures';

/**
 * "Problems (n)" for a layout that draws it outside the workspace (the object panel's foot, beside Terminal).
 * The SAME source and item the workspace's own status bar reads — `useBuildFailures` and `ProblemsStatusItem` —
 * so the count cannot differ, and opening it shows the workspace's Problems tab.
 */
export function ProblemsFootItem({ projectId }: { projectId: WorkspaceId }) {
  const failures = useBuildFailures(projectId);
  return <ProblemsStatusItem count={failures.length} onOpen={() => sendWorkspaceCommand(projectId, { type: 'showPanel', panel: 'problems' })} />;
}
