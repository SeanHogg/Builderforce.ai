import { useEffect } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { useRolePreview } from '@/lib/RolePreviewContext';
import { useAttention } from '@/lib/useAttention';

/**
 * Tells the shell whether the controls the top bar puts behind the header's People have something to say: setup is unfinished, a role
 * is being previewed, or the manager is at work. Draws nothing, and a component of its own so that only it follows the feed.
 */
export function BoardHeaderNews({ setup, report }: { setup: boolean; report: (attention: boolean) => void }) {
  const { hasTenant } = useAuth();
  const { previewRole } = useRolePreview();
  const { manager } = useAttention(undefined, hasTenant);
  const attention = setup || previewRole !== null || (hasTenant && manager?.recentlyActive === true);
  useEffect(() => { report(attention); }, [attention, report]);
  useEffect(() => () => report(false), [report]);
  return null;
}
