/**
 * The safe placeholder for a node that cannot be inspected (MEM-14): `missing` (not in the projection, or a link to a
 * file that does not exist) or `restricted` (withheld from this person). It names neither the node's path nor its
 * contents — a withheld node's ref is never echoed back.
 */

import type { KnowledgeGraphLabels } from '../labels';
import { cssVar } from '../scene/themeColors';
import type { NodeAccess } from './nodeQuery';

export function UnavailableNode({ access, labels }: { access: Exclude<NodeAccess, 'ok'>; labels: Pick<KnowledgeGraphLabels, 'explorerUnavailableMissing' | 'explorerUnavailableRestricted'> }) {
    return (
        <p role="status" data-node-unavailable={access} style={{ margin: 0, fontSize: 12, color: cssVar('muted'), border: `1px dashed ${cssVar('border')}`, borderRadius: 8, padding: '8px 10px' }}>
            {access === 'restricted' ? labels.explorerUnavailableRestricted : labels.explorerUnavailableMissing}
        </p>
    );
}
