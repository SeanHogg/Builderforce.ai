import { named } from './named.js';
import { obj, S } from '../builtinToolSchema.js';

export const creativeTools = named({
  'creative.capabilities': {
    description: 'List Builderforce-owned creative artifact capabilities, media kinds, and supported output formats. Provider-neutral: no external service is required or implied.',
    parameters: obj({}),
    mutates: false,
  },
  'creative.compose': {
    description: 'Compile a provider-neutral creative brief into a canonical Builderforce Canvas artifact manifest for images, animation, podcasts, comics, games, CAD, 3D models, resumes, templates, video, voice, documents, presentations, or files.',
    parameters: obj({ kind: S, title: S, brief: S, templateId: S, outputFormat: S }, ['kind', 'title']),
    mutates: false,
  },
});
