/**
 * knowledge/packCredentials.ts — no host credential travels inside a portable pack (MEM-13). A pack carries the PROSE a
 * review read — fact text, node labels and excerpt badges, retrieval card text — and a folder's README or `.env.example`
 * can hold a live token. Every such field is put through THE secret redactor (`@builderforce/secret-redaction`, the same
 * pattern set the deploy-descriptor parser and the logs use) when the pack is made AND when it is installed (a file made
 * by an older host, or edited by hand, is redacted on its way to the platform), so the archive never holds one. A host's
 * home folder in that prose is masked too (`HOME_PATH`): no account name of the machine travels.
 *
 * Structural fields (refs, hashes, kinds, keys, paths) are never touched: they are ids, and a masked id would break the
 * graph. Pure and deterministic: equal input is equal output, and a pack with nothing to redact is returned as it is.
 */

import { redactSecrets } from '@builderforce/secret-redaction';
import type { Extracted, IndexDoc, StoredFact } from '@seanhogg/builderforce-memory/knowledge';
import type { PackSnapshot, PortableKnowledgePack } from './portablePack.js';

/** Shorter text cannot hold an assignment or a token the redactor recognises. */
const MIN_REDACT_CHARS = 8;

/**
 * A host's home folder inside prose (`/Users/ada/…`, `/home/ada/…`, `C:\Users\ada\…`, `/root/…`): it names the person's
 * account on the machine the pack was made on, so it becomes `~`. Only at a path's START (not after a word character, `.`,
 * `~` or `-`), so a root-relative `docs/home/page.md` is left alone. Other absolute paths (`/etc/nginx/nginx.conf`) are
 * what an environment pack is ABOUT and stay.
 */
const HOME_PATH = /(?<![\w.~-])(?:[A-Za-z]:)?[\\/](?:(?:Users|home)[\\/][^\\/\s"'`<>|]+|root(?=[\\/]))/gi;

/** `s` with every credential and host home folder masked. */
const redact = (s: string): string => (s.length < MIN_REDACT_CHARS ? s : redactSecrets(s).replace(HOME_PATH, '~'));

function redactBadges(badges: Record<string, number | string> | undefined): Record<string, number | string> | undefined {
    if (!badges) return badges;
    let changed = false;
    const out: Record<string, number | string> = {};
    for (const [k, v] of Object.entries(badges)) {
        const next = typeof v === 'string' ? redact(v) : v;
        if (next !== v) changed = true;
        out[k] = next;
    }
    return changed ? out : badges;
}

function redactExtracted(e: Extracted): Extracted {
    let changed = false;
    const nodes = e.nodes.map((n) => {
        const label = redact(n.label);
        const badges = redactBadges(n.badges);
        if (label === n.label && badges === n.badges) return n;
        changed = true;
        return { ...n, label, ...(badges ? { badges } : {}) };
    });
    return changed ? { ...e, nodes } : e;
}

function redactFact(f: StoredFact): StoredFact {
    const content = redact(f.content);
    return content === f.content ? f : { ...f, content };
}

function redactCard(c: IndexDoc): IndexDoc {
    const text = redact(c.text);
    return text === c.text ? c : { ...c, text };
}

const mapRecord = <T>(rec: Record<string, T[]>, fn: (t: T) => T): Record<string, T[]> =>
    Object.fromEntries(Object.entries(rec).map(([k, list]) => [k, list.map(fn)]));

/** `pack` with every credential in its prose redacted. */
export function redactPackCredentials(pack: PortableKnowledgePack): PortableKnowledgePack {
    const s = pack.snapshot;
    const snapshot: PackSnapshot = {
        ...s,
        facts: mapRecord(s.facts, redactFact),
        extracted: mapRecord(s.extracted, redactExtracted),
    };
    return { ...pack, snapshot, ...(pack.cards ? { cards: pack.cards.map(redactCard) } : {}) };
}
