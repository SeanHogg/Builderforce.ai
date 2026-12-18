import { describe, expect, it } from 'vitest';
import { htmlFromText } from './html.js';

describe('htmlFromText', () => {
  it('escapes markup and turns newlines into <br>', () => {
    expect(htmlFromText('a <b>"x"</b> & \'y\'\nz')).toBe('a &lt;b&gt;&quot;x&quot;&lt;/b&gt; &amp; &#39;y&#39;<br>z');
  });

  it('regression: escaping happens before the <br> substitution, so the inserted tag survives', () => {
    expect(htmlFromText('<br>\n')).toBe('&lt;br&gt;<br>');
  });
});
