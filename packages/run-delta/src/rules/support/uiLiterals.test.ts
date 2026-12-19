import { describe, expect, it } from 'vitest';
import {
    blankCharacterReferences, COLOUR_EXEMPT, colourLiterals, findHardcodedStrings, hasLiteralHex, isGuardedPath, lockedColourSlots, repoColourExempt,
    UI_TEXT_ATTRIBUTES,
} from './uiLiterals.mjs';

const kinds = (src: string, attributes?: readonly string[]) =>
    findHardcodedStrings(src, attributes ? { attributes } : {}).map((f) => `${f.kind}:${f.text}`);

describe('uiLiterals: strings', () => {
    it('regression: the default attributes are the frontend guard\'s four, and label is opt-in', () => {
        expect(UI_TEXT_ATTRIBUTES).toEqual(['placeholder', 'aria-label', 'title', 'alt']);
        expect(kinds('<Field label="Project name" />')).toEqual([]);
        expect(kinds('<Field label="Project name" />', [...UI_TEXT_ATTRIBUTES, 'label'])).toEqual(['label:Project name']);
    });

    it('regression: JSX text and attribute literals are found with their 1-based line', () => {
        const found = findHardcodedStrings('const a = 1;\n<input placeholder="Search projects" />\n<button>Save changes</button>');
        expect(found).toEqual([{ ln: 2, kind: 'placeholder', text: 'Search projects' }, { ln: 3, kind: 'jsx-text', text: 'Save changes' }]);
    });

    it('regression: translated nodes, comments, type declarations and code-like text are exempt', () => {
        expect(kinds('<button>{t("save")}</button>')).toEqual([]);
        expect(kinds('// <b>Not shipped</b>')).toEqual([]);
        expect(kinds('interface Props {\n  rows: Record<string, Row>;\n}')).toEqual([]);
        expect(kinds('<div className="flex">flex</div>')).toEqual([]);
    });

    it('regression: guarded paths are JSX/TSX UI source only', () => {
        expect(isGuardedPath('frontend/src/components/Foo.tsx')).toBe(true);
        expect(isGuardedPath('frontend\\src\\i18n\\Foo.tsx')).toBe(false);
        expect(isGuardedPath('frontend/src/components/Foo.spec.jsx')).toBe(false);
        expect(isGuardedPath('frontend/src/lib/foo.ts')).toBe(false);
    });
});

describe('uiLiterals: colours', () => {
    it('regression: a hex anywhere counts for the file-level check, and the check is repeatable (no regex state leaks)', () => {
        expect(hasLiteralHex('color: #0a0f1a;')).toBe(true);
        expect(hasLiteralHex('color: #0a0f1a;')).toBe(true);
        expect(hasLiteralHex('id: abc#12;')).toBe(false);
        expect(hasLiteralHex('&#123;')).toBe(false);
    });

    it('regression: a numeric character reference is blanked to as many spaces, so every later offset holds', () => {
        const text = blankCharacterReferences("const pipe = '#124;';");
        expect(text).toBe('const pipe =        ;');
        expect(hasLiteralHex(text)).toBe(false);
    });

    it('regression: a functional colour in a slot counts; in a var() fallback, a gradient or a shadow it does not', () => {
        expect(lockedColourSlots('background: rgba(34,197,94,0.12);')).toEqual([{ index: 0, slot: 'background: rgba(34,197,94,0.12)' }]);
        expect(lockedColourSlots('color: var(--x, rgba(0,0,0,.5));')).toEqual([]);
        expect(lockedColourSlots('background: linear-gradient(0deg, rgba(0,0,0,.5), red);')).toEqual([]);
        expect(lockedColourSlots('box-shadow: 0 0 2px rgba(0,0,0,.5);')).toEqual([]);
    });

    it('regression: colourLiterals reports a painting hex and a slot colour call in offset order, and skips a fallback hex', () => {
        const text = ".a { border-color: #FFF; }\n.b { color: var(--t, #123456); }\n.c { fill: hsl(210 90% 60%); }";
        expect(colourLiterals(text, { hex: 'painting' }).map((c) => [c.literal, text.slice(c.index, c.index + c.length)])).toEqual([
            ['#fff', '#FFF'],
            ['hsl', 'hsl(210 90% 60%)'],
        ]);
    });

    it('regression: a functional colour is anchored on its balanced call, not the rest of the slot', () => {
        const text = "style={{ color: 'rgb(1,(2),3)', padding: 4 }}";
        expect(colourLiterals(text).map((c) => text.slice(c.index, c.index + c.length))).toEqual(['rgb(1,(2),3)']);
    });

    it('regression: with hex "painting", a `--token: <colour>` declaration and an `#id` selector are not literals', () => {
        const painting = { hex: 'painting' } as const;
        expect(hasLiteralHex(':root {\n  --surface: #222222;\n}', painting)).toBe(false);
        expect(colourLiterals(':root { --wash: rgba(0,0,0,.4); --ink: #111; }', painting)).toEqual([]);
        for (const css of ['#add-button { color: red; }', '#abc, #def {}', '#bad:hover {}', '#cafe.x {}', '#face\n{ }']) {
            expect(hasLiteralHex(css, painting)).toBe(false);
        }
        expect(colourLiterals('.a { color: #fff; }\n.b { border: 1px solid #ccc }', painting).map((c) => c.literal)).toEqual(['#fff', '#ccc']);
        expect(colourLiterals("const pal = { a: '#fff', b: { c: 1 } };", painting).map((c) => c.literal)).toEqual(['#fff']);
    });

    it('regression: by default (the design-scale guard as at HEAD) every hex counts: a fallback, a token declaration, a selector', () => {
        expect(hasLiteralHex('color: var(--t, #123456);')).toBe(true);
        expect(hasLiteralHex(':root {\n  --surface: #222222;\n}')).toBe(true);
        expect(hasLiteralHex('#add-button { color: red; }')).toBe(true);
        const text = '.b { color: var(--t, #123456); }';
        expect(colourLiterals(text).map((c) => [c.literal, c.index])).toEqual([['#123456', text.indexOf('#')]]);
    });

    it('regression: COLOUR_EXEMPT as repo paths names the frontend\'s own files, never the same suffix under another src/', () => {
        const exempt = (path: string) => COLOUR_EXEMPT.map(repoColourExempt).some((source) => new RegExp(source).test(path));
        expect(exempt('frontend/src/app/globals.css')).toBe(true);
        expect(exempt('frontend/src/lib/qrCode.ts')).toBe(true);
        expect(exempt('frontend/src/components/Chip.tsx')).toBe(false);
        expect(exempt('tenant-a/src/lib/qrCode.ts')).toBe(false);
        expect(exempt('packages/kit/src/app/globals.css')).toBe(false);
        // An unanchored entry (a test file) applies anywhere, as in the guard.
        expect(exempt('packages/kit/src/Chip.test.tsx')).toBe(true);
        expect(COLOUR_EXEMPT.every((re) => re.flags === '')).toBe(true);
    });
});

describe('uiLiterals: data attributes', () => {
    it('regression: with boundary "own", `data-label` / `data-title` are data, not copy; `title` / `aria-label` still are', () => {
        const own = (src: string, attributes?: readonly string[]) =>
            findHardcodedStrings(src, { boundary: 'own', ...(attributes ? { attributes } : {}) }).map((f) => `${f.kind}:${f.text}`);
        expect(own('<li data-title="Row heading" data-label="Pick one" />', [...UI_TEXT_ATTRIBUTES, 'label'])).toEqual([]);
        expect(own('<li title="Row heading" />')).toEqual(['title:Row heading']);
        expect(own('<li aria-label="Close panel" />')).toEqual(['aria-label:Close panel']);
    });

    it('regression: by default (the frontend guard as at HEAD) `data-title` / `data-alt` read as `title` / `alt`', () => {
        expect(kinds('<li data-title="Row heading" />')).toEqual(['title:Row heading']);
        expect(kinds('<img data-alt="Team photo" />')).toEqual(['alt:Team photo']);
    });
});
