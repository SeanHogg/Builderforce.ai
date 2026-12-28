import { named } from './named.js';
import { obj, S } from '../builtinToolSchema.js';

export const legalTools = named({
  'legal.get': {
    description: 'Get the active platform legal documents (Terms of Use + Privacy Policy) — version, title and full Markdown content. Pass docType ("terms" | "privacy") for just one.',
    parameters: obj({ docType: S }),
    mutates: false,
  },
  'legal.set': {
    description: 'Amend the ACTIVE legal document in place (no new version unless you change `version`). Use this to edit the current Terms of Use or Privacy Policy. docType and content (full Markdown) are required; title and version are optional. Superadmin only.',
    parameters: obj({ docType: S, content: S, title: S, version: S }, ['docType', 'content']),
    mutates: true,
  },
  'legal.publish': {
    description: 'Publish a NEW version of a legal document and make it the active one (the old version is retired). docType, version (must be new, e.g. "1.1.0") and content (full Markdown) are required; title optional. Superadmin only.',
    parameters: obj({ docType: S, version: S, content: S, title: S }, ['docType', 'version', 'content']),
    mutates: true,
  },
});
