/** Architecture decision records, Nygard (2011) and MADR 3. Pure. */

const ADR_DIR = /(^|\/)(adr|adrs|decisions)\//i;
const NUMBERED = /(^|\/)\d{4}-[^/]*\.md$/i;
const MARKDOWN = /\.(md|mdx|markdown)$/i;
const ADR_HEADING = /^##\s+(status|context|context and problem statement|decision|decision outcome)\s*$/im;

export interface Adr { title: string; status?: string; date?: string; context?: string; decision?: string }

/** Whether `path` may hold a decision record before its text is read. */
export const isAdrCandidate = (path: string): boolean => MARKDOWN.test(path) && (ADR_DIR.test(path) || NUMBERED.test(path));

/** A record by its folder, or a numbered file whose text carries decision-record headings. */
export function isAdrPath(path: string, text?: string): boolean {
    if (!MARKDOWN.test(path)) return false;
    return ADR_DIR.test(path) || (NUMBERED.test(path) && text !== undefined && ADR_HEADING.test(text));
}

function frontMatter(md: string): { fields: Map<string, string>; body: string } {
    const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(md);
    const fields = new Map<string, string>();
    for (const line of match?.[1]?.split(/\r?\n/) ?? []) {
        const pair = /^([\w-]+):\s*(.*)$/.exec(line);
        if (pair) fields.set(pair[1]!.toLowerCase(), pair[2]!.trim().replace(/^["']|["']$/g, ''));
    }
    return { fields, body: match ? md.slice(match[0].length) : md };
}

/** `## heading` (lower-cased) → the section's text. */
function sections(body: string): Map<string, string> {
    const out = new Map<string, string[]>();
    let current: string[] | undefined;
    for (const line of body.split(/\r?\n/)) {
        const heading = /^##\s+(.+?)\s*$/.exec(line);
        if (heading) out.set(heading[1]!.toLowerCase(), (current = []));
        else current?.push(line);
    }
    return new Map([...out].map(([k, lines]) => [k, lines.join('\n').trim()]));
}

export function parseAdr(md: string): Adr | undefined {
    const { fields, body } = frontMatter(md);
    const title = /^#\s+(.+?)\s*$/m.exec(body)?.[1]?.replace(/^\d+\.\s+/, '');
    if (!title) return undefined;
    const parts = sections(body);
    const status = fields.get('status') || parts.get('status')?.split('\n')[0];
    const date = fields.get('date') || /^date:\s*(.+)$/im.exec(body)?.[1]?.trim();
    const context = parts.get('context') ?? parts.get('context and problem statement');
    const decision = parts.get('decision') ?? parts.get('decision outcome');
    if (!status && !context && !decision) return undefined;
    return {
        title,
        ...(status ? { status } : {}), ...(date ? { date } : {}),
        ...(context ? { context } : {}), ...(decision ? { decision } : {}),
    };
}
