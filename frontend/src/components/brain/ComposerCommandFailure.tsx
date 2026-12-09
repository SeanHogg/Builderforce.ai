import { ComposerCommandReply } from '@seanhogg/builderforce-brain-ui';
import type { SurfaceComposerCommands } from '@/lib/brain/composerCommands/useSurfaceComposerCommands';

/**
 * A command's answer that no conversation row could hold (nothing recorded it): drawn in the surface's notices, dismissible.
 * ONE component for every web surface (the Brain panel and the Creation Canvas) so the failure reads the same in both.
 */
export function ComposerCommandFailure({ commands }: { commands: SurfaceComposerCommands }) {
  if (!commands.failure) return null;
  return (
    <ComposerCommandReply
      reply={commands.failure}
      labels={commands.labels}
      menuLabels={commands.menuLabels}
      commands={commands.commands}
      onRun={commands.run}
      onDismiss={commands.dismissFailure}
    />
  );
}
