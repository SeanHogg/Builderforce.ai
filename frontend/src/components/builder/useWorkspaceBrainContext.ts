// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary (the `domainExtras.tsx` rule).

import { useCallback, useEffect, useMemo } from 'react';
import { useBrainContext } from '@/lib/brain';
import type { ProjectModality } from '@/lib/modality';
import { previewPicksContext, usePreviewPicks } from '@/lib/workspace/previewPick';
import { AGENT_TEAM_FLOW } from '@/lib/workforce/workforceFlow';

/** How this workspace's Brain makes and runs an agent team (the Canvas prompt says the same, `workforceFlow`). */
const AGENT_TEAM_RULE = `AN AGENT TEAM, AI WORKFORCE OR AGENTS FOR THIS APP: call canvas_add_agent_team. ${AGENT_TEAM_FLOW} If its run could not be restarted, use workspace_application_stop then workspace_application_start.`;

/**
 * What the Brain is told about this workspace: the project, its type, the file
 * open in the editor, and the elements picked in the preview (`previewPick`) — the
 * ONE way "Select to edit" reaches the Brain. One `extraSystem` feeds both the global Brain (via
 * the context) and the docked panel, so they speak with identical awareness.
 *
 * Also handles a deep link: docked, the panel takes the chat/ticket as props
 * (only the chat id is published); not docked, the floating drawer is seeded and
 * opened. (A one-shot PROMPT used to ride here from the Studio home; a Studio
 * prompt now opens a canvas session on the Studio lens, whose first turn runs it.) Returns `openDrawer` for the non-docked "Ask AI" button.
 */
export function useWorkspaceBrainContext({ projectId, modality, activeFile, activeFileContent, docked, initialChatId, initialTicket }: {
  projectId: number;
  modality: ProjectModality;
  activeFile: string | undefined;
  activeFileContent: string | undefined;
  docked: boolean;
  initialChatId?: number | null;
  initialTicket?: { kind: string; ref: string };
}) {
  const { setContext, setOpen } = useBrainContext();

  const picks = usePreviewPicks();
  const extraSystem = useMemo(() => {
    const parts = [
      activeFile
        ? `The user currently has the file \`${activeFile}\` open.${activeFileContent ? `\n\nCurrent content of that file:\n\`\`\`\n${activeFileContent.slice(0, 4000)}\n\`\`\`` : ''}`
        : null,
      previewPicksContext(picks) || null,
      AGENT_TEAM_RULE,
    ].filter(Boolean);
    return parts.join('\n\n');
  }, [activeFile, activeFileContent, picks]);

  useEffect(() => {
    setContext({ projectId, modality, extraSystem });
  }, [setContext, projectId, modality, extraSystem]);

  useEffect(() => {
    if (initialChatId == null && !initialTicket) return;
    if (docked) {
      if (initialChatId != null) setContext({ initialChatId });
      return;
    }
    setContext({
      ...(initialChatId != null ? { initialChatId } : {}),
      ...(initialTicket ? { initialTicket } : {}),
    });
    setOpen(true);
  }, [initialChatId, initialTicket, docked, setContext, setOpen]);

  const openDrawer = useCallback(() => {
    setContext({ projectId, modality });
    setOpen(true);
  }, [setContext, setOpen, projectId, modality]);

  return { extraSystem, openDrawer };
}
