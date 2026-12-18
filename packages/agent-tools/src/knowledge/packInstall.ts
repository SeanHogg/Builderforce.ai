/**
 * knowledge/packInstall.ts — a portable pack as a workspace INSTALLS it (PRD 40 OD-2, MEM-04): admitted first
 * ({@link assertPackAdmissible}: compatible version, rows only of its declared root, no path with a way out), then rebased
 * onto its `pack:` root (collision-resistant: the slug of its name plus a hash of its original root id) with a scope titled
 * like the pack. A pack already on a `pack:` root keeps it, so a pack downloaded back re-installs in place and a repeated
 * install of the same pack lands on the SAME root (a new generation, never a second copy of its sources).
 *
 * Admission runs before anything else, so a caller that replaces an installed pack checks the new one before it touches
 * the old: a refused pack leaves the active one usable. Pure.
 */

import { assertPackAdmissible } from './packAdmission.js';
import { redactPackCredentials } from './packCredentials.js';
import { rebasePackRoot, type PortableKnowledgePack } from './portablePack.js';
import { isWellFormedPackRootId, packRootIdFor } from './rootId.js';

export function installablePack(pack: PortableKnowledgePack): PortableKnowledgePack {
    assertPackAdmissible(pack);
    const rootId = isWellFormedPackRootId(pack.rootId) ? pack.rootId : packRootIdFor(pack.name, pack.rootId);
    const rebased = rebasePackRoot(pack, rootId);
    const known = rebased.snapshot.scopes.find((s) => s.rootId === rebased.rootId);
    // The pack's provenance (OD-3) rides its scope; the server keeps it for pack roots only.
    const scope = { ...(known ?? { packs: [] }), rootId: rebased.rootId, title: rebased.title, ...(pack.provenance ? { provenance: pack.provenance } : {}) };
    // Redacted again on the way in: a file made before packs were redacted, or edited by hand, never carries a credential
    // (or a host home folder) to the platform. A pack made by `packFromSnapshot` comes back as it is.
    return redactPackCredentials({ ...rebased, snapshot: { ...rebased.snapshot, scopes: [scope, ...rebased.snapshot.scopes.filter((s) => s.rootId !== rebased.rootId)] } });
}
