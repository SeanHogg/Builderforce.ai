/** `code_dossier` — the model READS the deterministic dossier and interprets it; it never derives an answer itself. */

import { defineTool, type ToolDefinition, type ToolResult } from '../../tool.js';
import { MAX_SCOPE_QUERY_CHARS as MAX_SCOPE_CHARS } from './build.js';
import { DOSSIER_FACETS, type DossierFacet } from './model.js';

const MAX_ROOT_ID_CHARS = 256;

const failed = (error: string): ToolResult => ({ data: { ok: false, error } });
const textArg = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

export const codeDossierTool: ToolDefinition = defineTool({
    name: 'code_dossier',
    workspace: { name: 'dossier', batch: 'input' },
    description:
        'Who, what, where, when, why and how for a part of this codebase, derived deterministically from the knowledge graph, git history and file text. Every answer cites its evidence; a facet with no answer is listed as a gap with the reason. Interpret the result; do not guess beyond it.',
    parameters: {
        type: 'object',
        properties: {
            scope: { type: 'string', description: 'A node ref, repo-relative path, path suffix or symbol name. Omit for the whole root.' },
            facets: { type: 'array', items: { type: 'string', enum: [...DOSSIER_FACETS] }, description: 'Only these facets.' },
            rootId: { type: 'string', description: 'Another open root, by id. Omit for the current one.' },
        },
    },
    requires: ['knowledge.dossier'],
    async execute(args, ctx): Promise<ToolResult> {
        const capability = ctx.caps.dossier;
        if (!capability) return failed('No code dossier is available on this surface.');
        const scope = textArg(args.scope);
        const rootId = textArg(args.rootId);
        if (scope.length > MAX_SCOPE_CHARS) return failed(`scope is longer than ${MAX_SCOPE_CHARS} characters.`);
        if (rootId.length > MAX_ROOT_ID_CHARS) return failed(`rootId is longer than ${MAX_ROOT_ID_CHARS} characters.`);
        const asked: unknown[] = Array.isArray(args.facets) ? args.facets : [];
        const facets: DossierFacet[] = DOSSIER_FACETS.filter((f) => asked.includes(f));
        try {
            const dossier = await capability.dossier({
                ...(scope ? { scope } : {}), ...(rootId ? { rootId } : {}), ...(facets.length > 0 ? { facets } : {}),
            });
            return { data: { ok: true, dossier } };
        } catch (error) {
            return failed(error instanceof Error ? error.message : String(error));
        }
    },
});
