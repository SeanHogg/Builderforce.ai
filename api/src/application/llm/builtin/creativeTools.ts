/**
 * creative built-in tools — the `creative` slice of the platform CATALOG, extracted verbatim from
 * `builtinMcpService.ts` (order preserved; the composer spreads it in place).
 */

import { CREATIVE_CAPABILITIES, creativeOutputFormats, creativeOutputProfile } from '@builderforce/creation-canvas-contract';
import { obj, S, str } from '../builtinToolSchema';
import { type BuiltinTool } from '../builtinToolContext';

export const CREATIVE_TOOLS: BuiltinTool[] = [
  // ---- Native creative platform -----------------------------------------
  {
    tool: 'creative.capabilities',
    mutates: false,
    description: 'List Builderforce-owned creative artifact capabilities, media kinds, and supported output formats. Provider-neutral: no external service is required or implied.',
    parameters: obj({}),
    run: async () => ({
      capabilities: CREATIVE_CAPABILITIES,
      contract: 'builderforce.creation-canvas.v1',
      providerNeutral: true,
    }),
  },
  {
    tool: 'creative.compose',
    mutates: false,
    description: 'Compile a provider-neutral creative brief into a canonical Builderforce Canvas artifact manifest for images, animation, podcasts, comics, games, CAD, 3D models, resumes, templates, video, voice, documents, presentations, or files.',
    parameters: obj({ kind: S, title: S, brief: S, templateId: S, outputFormat: S }, ['kind', 'title']),
    run: async (_ctx, a) => {
      const kind = str(a.kind).trim();
      const capability = CREATIVE_CAPABILITIES.find((entry) => entry.kind === kind);
      if (!capability) throw new Error(`Unsupported creative kind '${kind}'.`);
      const requestedOutput = str(a.outputFormat).trim();
      // Resolved through the PROFILE rather than a label list, so an accepted format also
      // yields the extension and mime the artifact will carry — see `CreativeOutputProfile`.
      const formats = creativeOutputFormats(kind);
      if (requestedOutput && !creativeOutputProfile(kind, requestedOutput)) {
        throw new Error(`Unsupported ${kind} output '${requestedOutput}'. Supported outputs: ${formats.join(', ')}.`);
      }
      return {
        manifestVersion: 1,
        artifactId: crypto.randomUUID(),
        kind: capability.kind,
        capabilityId: capability.capabilityId,
        mediaKind: capability.mediaKind,
        provider: 'native',
        title: str(a.title).trim().slice(0, 200),
        brief: str(a.brief).trim().slice(0, 40_000),
        templateId: str(a.templateId).trim() || null,
        outputFormat: requestedOutput || formats[0],
        status: 'Draft',
      };
    },
  },
];
