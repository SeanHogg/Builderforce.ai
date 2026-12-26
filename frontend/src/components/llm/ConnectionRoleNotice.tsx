import { GateHint } from '@/components/ui/GateHint';
import { useManagerGate } from '@/lib/useDeveloperGate';

/**
 * The visible half of the model-connection gate. A disabled control explains itself with a
 * tooltip, which a touch screen never shows, so each connection surface states the role once.
 * Renders nothing for someone who holds it.
 */
export function ConnectionRoleNotice() {
  const { title } = useManagerGate('integrations.manage');
  return title === undefined ? null : <div role="note" style={{ marginBottom: 14 }}><GateHint>{title}</GateHint></div>;
}
