import type { ReactNode } from 'react';
import type { BrainCapabilitySurface, BrainModality } from '@/lib/brain';
import type { BrainSeed } from '@/lib/brain/hooks/useSeededDraft';

export interface BrainPanelProps {
  variant: 'page' | 'docked';
  /** Lock the Brain to one project (docked-in-IDE / project pages). */
  pinnedProjectId?: number | null;
  /**
   * The project the user is currently viewing (e.g. the Tasks board scoped to
   * `?project=14`). Injected into the system prompt as the default project for
   * project-scoped actions — WITHOUT pinning chats or switching persona.
   */
  viewingProjectId?: number | null;
  /** Active modality — drives the docked Brain's persona. */
  modality?: BrainModality;
  /** Extra system-prompt context (e.g. the IDE's open file). */
  extraSystem?: string;
  /** Deep-link: select this chat on mount. */
  initialChatId?: number | null;
  /**
   * One-shot prompt to auto-send on mount (e.g. a landing-page prompt replayed
   * after auth). Sent exactly once; `conv.send` creates+selects a chat on demand.
   */
  initialPrompt?: string;
  /** Text for the composer, not to be sent: what the person typed before the panel opened. */
  initialDraft?: string;
  /** Told when the prompt was sent or the draft taken, and given back what was not sent. */
  onSeed?: (seed: BrainSeed) => void;
  /**
   * One-shot work item to auto-link the opened chat to (`?ticket=<kind>:<ref>`), so
   * clicking an item opens a chat already tied to it — parity with the VS Code "open
   * task" flow. Handled once; ensures a chat exists, then reuses `brain.linkChatTicket`.
   */
  initialTicket?: { kind: string; ref: string };
  /**
   * Which capability set this surface offers ("what are we making?"). Brain
   * Storm authors artifacts (document / slides / data viz / spreadsheet); the
   * IDE builds and runs things (website / design / mobile / animation / 3D
   * game). See lib/brain/capabilities.ts.
   */
  capabilitySurface?: BrainCapabilitySurface;
  /** Docked only: close handler for the drawer chrome. */
  onClose?: () => void;
  /**
   * Docked only: what the agent currently sees, as the host words it (the IDE's open
   * file, the voice director's clone). Rendered beside the header's title, on one row.
   */
  headerContext?: ReactNode;
  /** Docked only: the host's own icon actions in the header (the workspace's "collapse panel"). */
  headerActions?: ReactNode;
}
