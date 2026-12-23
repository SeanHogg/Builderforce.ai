/** `visualizer_show` — put a ViewSpec on the host's visualizer (docs/specs/code-dossier.md §7). */

import { defineTool, type ToolDefinition, type ToolResult } from '../tool.js';
import { parseViewSpec, REPLAY_MODES, VIEW_HEIGHTS, VIEW_IDS } from './viewSpec.js';

const failed = (error: string): ToolResult => ({ data: { ok: false, error } });

const id = { type: 'string', minLength: 1 };
const ids = { type: 'array', items: id };

export const visualizerShowTool: ToolDefinition = defineTool({
    name: 'visualizer_show',
    description: 'Show something in the code visualizer: pick a view, optionally drill to, select or highlight node refs. Returns how much was drawn, which refs are not on the map (`missing`), and `pending`: refs accepted but not yet confirmed lit because the map is truncated.',
    parameters: {
        type: 'object',
        properties: {
            title: { type: 'string', description: 'What this view shows.' },
            say: { type: 'string', description: 'One sentence shown with the view.' },
            view: { type: 'string', enum: [...VIEW_IDS] },
            scope: { type: 'string', description: 'Node ref to drill to.' },
            select: { type: 'string', description: 'Node ref to select.' },
            line: { type: 'integer', minimum: 1 },
            highlight: { type: 'array', items: { type: 'string' }, description: 'Node refs to highlight.' },
            dimOthers: { type: 'boolean' },
            lens: { type: 'string' },
            colourBy: { type: 'string', description: 'A metric id such as owner or churn.' },
            height: { type: 'string', enum: [...VIEW_HEIGHTS] },
            pieces: { type: 'array', items: { type: 'string' } },
            chat: {
                description: 'Chat to focus: an id, or { id, watch }.',
                anyOf: [id, { type: 'object', properties: { id, watch: { type: 'boolean' } }, required: ['id'] }],
            },
            agents: {
                description: 'Agents to show: a list of ids, or { ids, focus }.',
                anyOf: [ids, { type: 'object', properties: { ids, focus: id }, minProperties: 1 }],
            },
            replay: {
                type: 'object',
                description: 'Timeline position: live, a commit, or a range.',
                properties: {
                    mode: { type: 'string', enum: [...REPLAY_MODES] },
                    commit: { type: 'string' },
                    from: { type: 'string' },
                    to: { type: 'string' },
                },
                required: ['mode'],
            },
        },
        required: ['title', 'view'],
    },
    requires: ['visualizer.view'],
    async execute(args, ctx): Promise<ToolResult> {
        const visualizer = ctx.caps.visualizer;
        if (!visualizer) return failed('No visualizer is available on this surface.');
        const spec = parseViewSpec(args);
        if (!spec) return failed(`Invalid view: give a title, a view (one of ${VIEW_IDS.join(', ')}) and well-formed optional fields.`);
        try {
            const { drawn, missing, pending } = await visualizer.show(spec);
            return { data: { ok: true, drawn, missing, ...(pending?.length ? { pending } : {}) } };
        } catch (error) {
            return failed(error instanceof Error ? error.message : String(error));
        }
    },
});
