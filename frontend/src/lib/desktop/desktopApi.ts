/**
 * The typed client for the Synapse desktop installers (`GET /api/spawn/downloads`, a public
 * route whose path predates Synapse being the one download). The shape is the
 * `@builderforce/desktop-installers` contract the api answers with. Components call this,
 * never `apiRequest` with a path of their own.
 */
import type { DesktopInstallers } from '@builderforce/desktop-installers';
import { oncePerPage } from '@/lib/oncePerPage';
import { openSourceBySlug } from '@/lib/openSourcePackages';

export type { DesktopInstallers };

/** Synapse ships from its own repository: the `builderforce-inference` row of the open-source
 *  registry, the same repo the api reads installers from. The download button's fallback, until
 *  `/api/spawn/downloads` names an installer. */
const SYNAPSE_REPO_URL = openSourceBySlug('builderforce-inference')?.repoUrl;
export const DESKTOP_RELEASES_URL = SYNAPSE_REPO_URL ? `${SYNAPSE_REPO_URL}/releases/latest` : '/open-source';

export const fetchDesktopInstallers = oncePerPage<DesktopInstallers>('/api/spawn/downloads');
