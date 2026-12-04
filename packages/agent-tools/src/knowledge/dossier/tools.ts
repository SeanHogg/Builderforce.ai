/** The dossier's two model tools, one list for the registry. */

import { visualizerShowTool } from '../visualizerTool.js';
import { codeDossierTool } from './dossierTool.js';

export { codeDossierTool, visualizerShowTool };
export const DOSSIER_TOOLS = [codeDossierTool, visualizerShowTool] as const;
