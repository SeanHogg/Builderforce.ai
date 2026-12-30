// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { htmlToMarkdown, markdownToHtml } from './richText';

/** The property the document editor depends on: opening markdown as HTML and
 * reading it back must return the same markdown. If this drifts, editing a
 * document silently rewrites the parts of it nobody touched. */
const roundTrip = (markdown: string) => htmlToMarkdown(markdownToHtml(markdown));

describe('markdownToHtml', () => {
  it('renders headings, emphasis, and links', () => {
    expect(markdownToHtml('# Title')).toBe('<h1>Title</h1>');
    expect(markdownToHtml('**bold** and *italic* and ~~gone~~')).toBe('<p><strong>bold</strong> and <em>italic</em> and <del>gone</del></p>');
    expect(markdownToHtml('[Builderforce](https://builderforce.ai)')).toBe('<p><a href="https://builderforce.ai">Builderforce</a></p>');
  });

  it('does not read emphasis inside a code span', () => {
    expect(markdownToHtml('use `a ** b` here')).toBe('<p>use <code>a ** b</code> here</p>');
  });

  it('leaves intra-word underscores alone', () => {
    expect(markdownToHtml('call read_local_session now')).toBe('<p>call read_local_session now</p>');
  });

  it('escapes markup in authored text', () => {
    expect(markdownToHtml('a <script>alert(1)</script> b')).toBe('<p>a &lt;script&gt;alert(1)&lt;/script&gt; b</p>');
  });

  it('nests lists by indentation', () => {
    expect(markdownToHtml('- one\n  - deep\n- two')).toBe('<ul><li>one<ul><li>deep</li></ul></li><li>two</li></ul>');
  });

  it('renders GFM tables', () => {
    expect(markdownToHtml('| A | B |\n| --- | --- |\n| 1 | 2 |'))
      .toBe('<table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table>');
  });

  it('keeps a fenced block verbatim', () => {
    expect(markdownToHtml('```ts\nconst a = 1 < 2;\n```')).toBe('<pre><code class="language-ts">const a = 1 &lt; 2;</code></pre>');
  });
});

describe('htmlToMarkdown', () => {
  it('preserves a stored media reference when an editor displays the device blob', () => {
    expect(htmlToMarkdown('<p><img alt="Figure" src="blob:device" data-media-reference="media:figure?docx-rel=rId1"></p>'))
      .toBe('![Figure](media:figure?docx-rel=rId1)');
  });
  it('reads back what a browser editing command produces', () => {
    expect(htmlToMarkdown('<div>plain <b>bold</b> text</div>')).toBe('plain **bold** text');
    expect(htmlToMarkdown('<p><span style="font-weight:bold">via style</span></p>')).toBe('**via style**');
    // A face is FORMATTING now, not a wrapper to discard: the browser's own
    // font command emits `<font face>`, and dropping it lost what was chosen.
    expect(htmlToMarkdown('<p><font face="Arial">unwrapped</font></p>')).toBe('[unwrapped]{font=Arial}');
  });

  it('drops an emphasis wrapper left empty by an undone format', () => {
    expect(htmlToMarkdown('<p>text<b></b></p>')).toBe('text');
  });

  it('escapes characters that would otherwise become structure', () => {
    expect(htmlToMarkdown('<p>2 * 3 * 4</p>')).toBe('2 \\* 3 \\* 4');
  });
});

describe('the formatting markdown cannot spell', () => {
  it('renders underline, colour, font and size as an editable surface shows them', () => {
    expect(markdownToHtml('[stressed]{u}')).toBe('<p><u>stressed</u></p>');
    expect(markdownToHtml('[warn]{color=#c0392b}')).toBe('<p><span style="color:#c0392b">warn</span></p>');
    expect(markdownToHtml('[big]{size=18pt}')).toBe('<p><span style="font-size:18pt">big</span></p>');
    expect(markdownToHtml('[serif]{font=Georgia}')).toBe('<p><span style="font-family:Georgia, &quot;Times New Roman&quot;, serif">serif</span></p>');
  });

  it('reads emphasis inside a span', () => {
    expect(markdownToHtml('[**loud**]{u}')).toBe('<p><u><strong>loud</strong></u></p>');
  });

  it('accepts the non-canonical order an editing command produces', () => {
    expect(markdownToHtml('**[loud]{u}**')).toBe('<p><u><strong>loud</strong></u></p>');
  });

  it('aligns blocks', () => {
    expect(markdownToHtml('Centred. {align=center}')).toBe('<p style="text-align:center">Centred.</p>');
    expect(markdownToHtml('# Title {align=center}')).toBe('<h1 style="text-align:center">Title</h1>');
  });

  it('leaves braces that are not this vocabulary alone', () => {
    expect(markdownToHtml('the payload is {ok: true}')).toBe('<p>the payload is {ok: true}</p>');
    expect(markdownToHtml('see [note]{unknown=1} here')).toBe('<p>see [note]{unknown=1} here</p>');
  });

  it('normalises whatever the browser hands back', () => {
    expect(htmlToMarkdown('<p><u>under</u></p>')).toBe('[under]{u}');
    expect(htmlToMarkdown('<p><span style="color: rgb(192, 57, 43)">warn</span></p>')).toBe('[warn]{color=#c0392b}');
    expect(htmlToMarkdown('<p><font color="#ff0000" size="5">shout</font></p>')).toBe('[shout]{color=#ff0000 size=18pt}');
    expect(htmlToMarkdown('<p style="text-align:center">Centred.</p>')).toBe('Centred. {align=center}');
    expect(htmlToMarkdown('<p align="right">Right.</p>')).toBe('Right. {align=right}');
  });

  it('merges nested marks into ONE span rather than nesting brackets', () => {
    expect(htmlToMarkdown('<p><span style="color:#c0392b"><u>both</u></span></p>')).toBe('[both]{u color=#c0392b}');
  });

  it('puts the span outside the emphasis whichever way the DOM nests them', () => {
    expect(htmlToMarkdown('<p><b><u>loud</u></b></p>')).toBe('[**loud**]{u}');
    expect(htmlToMarkdown('<p><u><b>loud</b></u></p>')).toBe('[**loud**]{u}');
  });

  it('does not let a span straddle a line break', () => {
    expect(htmlToMarkdown('<p><u>one<br>two</u></p>')).toBe('[one]{u}\n[two]{u}');
  });
});

describe('what a document writes stays what it was written as', () => {
  const parse = (markdown: string) => new DOMParser().parseFromString(`<!doctype html><body>${markdownToHtml(markdown)}</body>`, 'text/html').body;

  it.each([
    '<!--><b>note</b>-->',
    '<!---><b>note</b>-->',
    '<!-- one --!><b>note</b>-->',
    '<!-- one --><b>note</b>-->',
    '<!-- one ---!><b>note</b> -->',
  ])('regression: %s is one comment', (markdown) => {
    const nodes = Array.from(parse(`${markdown}\n\nAfter`).childNodes);
    expect(nodes.map((node) => node.nodeName)).toEqual(['#comment', 'P']);
  });

  it('keeps angle brackets in a comment through the editor', () => {
    expect(roundTrip('<!-- a < b > c -->')).toBe('<!--a < b > c-->');
    expect(markdownToHtml('<!--page-break-->')).toBe('<!--page-break-->');
  });

  it.each(['<!--a &lt; b-->', '<!--a &amp;lt; b-->', '<!--a & b &amp; c-->'])('regression: keeps an entity written in a comment: %s', (markdown) => {
    expect(roundTrip(markdown)).toBe(markdown);
  });

  /** Compared with prose of the same length: reading the line again from every bracket is thousands of times slower. */
  const run = (unit: string): string => unit.repeat(Math.ceil(60_000 / unit.length));
  it.each<[string, string]>([
    ...['[', '![', '[a](b', '![a](b', '[a](b "c', '[a] '].map((unit): [string, string] => [`a run of ${unit}`, run(unit)]),
    ['spaces in a paragraph', `a${run(' ')}b`],
    ['spaces in a heading', `# a${run(' ')}b`],
    ['hashes in a heading', `# a${run('#')}b`],
    ['spaces in a list item', `- ${run(' ')}a\u2028b`],
    ['spaces in a numbered item', `1. ${run(' ')}a\u2028b`],
    ['dashes under a table row', `| a |\n${run('-')}b`],
  ])('regression: reads %s in time in line with its length', (_name, hostile) => {
    const time = (markdown: string): number => Math.min(...[1, 2, 3].map(() => {
      const started = performance.now();
      markdownToHtml(markdown);
      return performance.now() - started;
    }));
    const prose = 'plain words '.repeat(5_000);
    expect(time(hostile)).toBeLessThan(200 * Math.max(time(prose), 1));
  });

  it.each([
    '![x[y](z)](title=note)',
    '![x](a[y](title=note))',
    '[t](![a](title=note))',
    '![`a`](`title=note`)',
    '![\u00001\u0000](\u00001\u0000) ![b](c)',
  ])('regression: a link and an image that overlap keep their own attributes: %s', (markdown) => {
    for (const element of parse(markdown).querySelectorAll('*')) {
      expect(['src', 'alt', 'href']).toEqual(expect.arrayContaining(element.getAttributeNames()));
    }
  });

  it('regression: emphasis marks in a URL are part of the URL', () => {
    expect(markdownToHtml('![A](https://example.com/*a*/~~b~~.png)')).toBe('<p><img src="https://example.com/*a*/~~b~~.png" alt="A"></p>');
    expect(markdownToHtml('*[A](https://example.com/_a_)*')).toBe('<p><em><a href="https://example.com/_a_">A</a></em></p>');
  });

  it('renders an image inside a link', () => {
    expect(markdownToHtml('[![A](https://example.com/a.png)](https://example.com)'))
      .toBe('<p><a href="https://example.com"><img src="https://example.com/a.png" alt="A"></a></p>');
  });

  it('reads a heading with or without its closing hashes', () => {
    expect(markdownToHtml('##  Title  ## ')).toBe('<h2>Title  ##</h2>');
    expect(markdownToHtml('## Title ##')).toBe('<h2>Title</h2>');
    expect(markdownToHtml('# C#')).toBe('<h1>C</h1>');
    expect(markdownToHtml('# #')).toBe('<h1></h1>');
  });

  it('reads a link that follows brackets with nothing in them', () => {
    expect(markdownToHtml('[]([A](https://example.com)')).toBe('<p>[](<a href="https://example.com">A</a></p>');
  });

  it('links to addresses that open, and shows any other as text', () => {
    for (const url of ['https://example.com', 'mailto:a@example.com', 'tel:+1555', '/about', '#top']) {
      expect(parse(`[A](${url})`).querySelector('a')?.getAttribute('href')).toBe(url);
    }
    for (const url of ['javascript:note', 'JavaScript:note', '\u0001javascript:note', 'vbscript:note', 'data:text/html,note']) {
      expect(parse(`[A](${url})`).querySelector('a')).toBeNull();
      expect(parse(`[A](${url})`).textContent).toContain('[A](');
    }
  });
});

describe('round trip', () => {
  const documents: ReadonlyArray<[string, string]> = [
    ['headings and prose', '# Market analysis\n\nThe **first** quarter grew *fast*.'],
    ['bullet list', '- one\n- two\n- three'],
    ['numbered list', '1. first\n2. second'],
    ['nested list', '- one\n  - deep\n  - deeper\n- two'],
    ['blockquote', '> A quoted line.'],
    ['table', '| Region | Revenue |\n| --- | --- |\n| EMEA | 12 |\n| APAC | 9 |'],
    ['fenced code', '```ts\nconst a = 1;\n```'],
    ['rule', 'Before\n\n---\n\nAfter'],
    ['link and image', '[Site](https://example.com) and ![Logo](https://example.com/a.png)'],
    ['inline code', 'Run `pnpm build` first.'],
    ['strikethrough', 'This is ~~wrong~~ right.'],
    ['mixed document', '# Report\n\nIntro paragraph.\n\n## Findings\n\n- Point one\n- Point two\n\n> Caveat.\n\n| A | B |\n| --- | --- |\n| 1 | 2 |'],
    // A document imported from Word or PDF carries the page breaks its author
    // declared. Editing must not flatten a twenty-page file into one page.
    ['declared page breaks', 'Page one.\n\n<!--page-break-->\n\nPage two.'],
    // The four a Word document arrives with and markdown has no syntax for.
    ['underline', 'A [stressed]{u} word.'],
    ['colour', 'A [warning]{color=#c0392b} word.'],
    ['font and size', 'A [display]{font=Georgia size=18pt} word.'],
    ['everything on one run', 'A [loud]{u color=#c0392b font="Times New Roman" size=14pt} word.'],
    ['a marked run inside emphasis', 'A [**loud**]{u} word.'],
    ['centred paragraph', 'Centred. {align=center}'],
    ['centred heading', '# Title {align=center}'],
    ['aligned list', '- one {align=center}\n- two {align=center}'],
  ];
  for (const [name, markdown] of documents) {
    it(`preserves ${name}`, () => expect(roundTrip(markdown)).toBe(markdown));
  }

  it('is stable on a second pass', () => {
    const once = roundTrip('# Title\n\nSome **bold** text.\n\n- a\n- b');
    expect(roundTrip(once)).toBe(once);
  });
});
