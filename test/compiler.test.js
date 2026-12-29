import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Marked } from 'marked';
import { compile } from '../src/index.js';
import { baseline } from '../src/parser.js';

const fixture = name => readFileSync(new URL(`../examples/${name}`, import.meta.url), 'utf8');
const retries = fixture('retries.mde');

function success(source, format) {
  const result = compile(source, { format });
  assert.deepEqual(result.diagnostics, []);
  assert.equal(typeof result.output, 'string');
  return result.output;
}

function article(html) {
  return html.match(/<article>\n([\s\S]*?)<\/article>/)[1];
}

test('ordinary Markdown and highlights render together, with literal inline code', () => {
  const { output, diagnostics } = compile('# Retries\n\nTry **this**: ==zero== and `==literal==`.\n', { format: 'html' });
  assert.deepEqual(diagnostics, []);
  assert.match(output, /<h1>Retries<\/h1>\s*<p>Try <strong>this<\/strong>: <mark>zero<\/mark> and <code>==literal==<\/code>\.<\/p>/);
});

test('the retries fixture produces the entire hand-written Markdown export', () => {
  assert.equal(success(retries, 'md'), fixture('retries.md'));
});

test('the retries HTML has the expected order, text, native reveal and exact code', () => {
  const output = success(retries, 'html');
  assert.match(output, /<html lang="en">/);
  assert.match(output, /<meta charset="utf-8">/);
  assert.match(output, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
  assert.match(output, /<title>Why does zero become three\?<\/title>/);
  assert.equal(article(output), `<h1>Why does zero become three?</h1>
<p>Your user set retries to <mark>zero</mark>. Predict the output before you run this.</p>
<pre><code class="language-js">const settings = { retries: 0 }
console.log(settings.retries || 3)
</code></pre>
<details>
<summary>What gets printed?</summary>
<p>It prints <strong>3</strong>. The logical OR operator uses its fallback when the left side is falsy. Zero is falsy.</p>
<p>Use <code>??</code> to keep zero and fall back only for <code>null</code> or <code>undefined</code>.</p>
<pre><code class="language-js">console.log(settings.retries ?? 3) // 0
</code></pre>
</details>
`);
  assert.doesNotMatch(output, /<script\b|<link\b/);
  const edited = retries.replace('It prints', 'The console prints');
  for (const format of ['html', 'md']) assert.match(success(edited, format), /The console prints/);
});

test('ordinary Markdown round-trips and renders like the configured baseline', () => {
  const plain = readFileSync(new URL('./fixtures/ordinary.md', import.meta.url), 'utf8');
  assert.equal(success(plain, 'md'), plain);
  const renderer = new Marked(baseline);
  assert.equal(article(success(plain, 'html')), renderer.parse(plain));
});

test('code, link destinations, image URLs and escapes remain literal', () => {
  const source = [
    '==one== \\==escaped== ===long=== ==== == spaced== ==spaced == ==a====b== ==two==',
    '',
    '[==label==](docs==v1==#tag "kept ==as is==") ![figure](./pic==id==.png)',
    '',
    '`==inline==`',
    '',
    '    ==indented==',
    '',
    '==before `code== still code` and [label](path==part) after.',
  ].join('\n');
  const expected = source.replace('==one==', '**one**').replace('==two==', '**two**').replace('==label==', '**label**');
  assert.equal(success(source, 'md'), expected);
  const output = article(success(source, 'html'));
  assert.deepEqual([...output.matchAll(/<mark>(.*?)<\/mark>/g)].map(match => match[1]), ['one', 'two', 'label']);
  assert.match(output, /<code>==indented==\n<\/code>/);
  assert.match(output, /<code>code== still code<\/code>/);
  assert.match(output, /href="docs==v1==#tag" title="kept ==as is=="/);
  assert.match(output, /href="\.\/pic==id==\.png"/);
  const link = '==before [label](path==part) after.';
  assert.equal(success(link, 'md'), link);
  assert.match(success(link, 'html'), /href="path==part"/);
});

test('highlights keep UTF-8 text and render punctuation as plain text', () => {
  const input = 'Text==naïve 茶 🫖==next, ==**plain**== and ==<u>&amp;</u>==.';
  const html = article(success(input, 'html'));
  assert.match(html, /Text<mark>naïve 茶 🫖<\/mark>next, <mark>\*\*plain\*\*<\/mark> and <mark>&lt;u&gt;&amp;amp;&lt;\/u&gt;<\/mark>/);
  assert.equal(success(input, 'md'), 'Text<strong>naïve 茶 🫖</strong>next, **\\*\\*plain\\*\\*** and **\\<u\\>\\&amp;\\</u\\>**.');
});

test('portable highlights remain bold beside word characters and punctuation', () => {
  const source = 'one==!x!==two, ==left = right== and ==A==.==B==.';
  const portable = success(source, 'md');
  const rendered = new Marked(baseline).parse(portable);
  assert.equal(rendered, '<p>one<strong>!x!</strong>two, <strong>left = right</strong> and <strong>A</strong>.<strong>B</strong>.</p>\n');
  assert.match(success(source, 'html'), /one<mark>!x!<\/mark>two/);
});

test('changes to nested inline text retain list and quote source prefixes', () => {
  const source = '>   ==quoted==\n>\n> - [==label==](/==literal==)\n>   and *==emphasis==*\n>\n>> ==nested==\n>>\n\n-\t==item==\n';
  assert.equal(success(source, 'md'), '>   **quoted**\n>\n> - [**label**](/==literal==)\n>   and ***emphasis***\n>\n>> **nested**\n>>\n\n-\t**item**\n');
  assert.match(success(source, 'html'), /<em><mark>emphasis<\/mark><\/em>/);
});

test('Setext headings and reference definitions keep their Markdown meaning', () => {
  const source = '==Setext==\n====\n\n[==label==][manual]\n\n[manual]: /manual?x==y\n';
  assert.equal(success(source, 'md'), '**Setext**\n====\n\n[**label**][manual]\n\n[manual]: /manual?x==y\n');
  assert.match(success(source, 'html'), /<article>\n<h1><mark>Setext<\/mark><\/h1>\n<p><a href="\/manual\?x==y"><mark>label<\/mark><\/a>/);
});

test('only top-level reveal directives are recognised and unknown directives stay ordinary', () => {
  const plain = [
    ':::other option', '', 'Visible paragraph.', '', ':::', '',
    '> :::reveal Quoted', '> ordinary', '> :::', '',
    '- list', '', '  :::reveal Indented', '  ordinary', '  :::', '',
    'No paragraph break', ':::reveal Not a block', 'ordinary', ':::',
  ].join('\n');
  assert.equal(success(plain, 'md'), plain);
  assert.doesNotMatch(article(success(plain, 'html')), /<details>/);
  assert.match(success(plain, 'html'), /<p>Visible paragraph\.<\/p>/);
});

test('reveals accept lists, paragraphs and both fence styles without stealing closers', () => {
  const source = [
    ':::reveal  **Title** <tag>  ', 'Paragraph ==one==.', '',
    '- ==two==', '- `==literal==`', '',
    '````text', ':::', '==kept==', '```', '````', '',
    '~~~text', ':::', ':::reveal just code', '~~~', ':::', 'After.',
  ].join('\n') + '\n';
  const html = article(success(source, 'html'));
  assert.match(html, /<summary>\*\*Title\*\* &lt;tag&gt;<\/summary>/);
  assert.match(html, /<li><mark>two<\/mark><\/li>/);
  assert.match(html, /<code class="language-text">:::\n==kept==\n```\n<\/code>/);
  assert.match(html, /<code class="language-text">:::\n:::reveal just code\n<\/code>/);
  assert.match(html, /<\/details>\n<p>After\.<\/p>/);
  const expected = [
    '**\\*\\*Title\\*\\* \\<tag\\>**', '', 'Paragraph **one**.', '',
    '- **two**', '- `==literal==`', '',
    '````text', ':::', '==kept==', '```', '````', '',
    '~~~text', ':::', ':::reveal just code', '~~~', '', 'After.',
  ].join('\n') + '\n';
  assert.equal(success(source, 'md'), expected);
});

test('empty inputs are valid and line endings normalize to LF', () => {
  assert.equal(success('', 'md'), '');
  assert.match(success('', 'html'), /<title>Markdown Extended<\/title>/);
  assert.equal(article(success('', 'html')), '');
  for (const format of ['html', 'md']) {
    assert.equal(success(retries.replaceAll('\n', '\r\n'), format), success(retries, format));
  }
});

test('malformed reveals have actionable, format-independent diagnostics with original positions', () => {
  const cases = [
    ['# Heading\n\n:::reveal   \n:::', 'MDE001', 3, 'Empty reveal title. Add a title after :::reveal.'],
    [retries.slice(0, -4), 'MDE002', 10, 'Unclosed reveal. Add a line containing ::: after the answer.'],
    [':::reveal Outer\n\n:::reveal Inner\n:::\n:::', 'MDE003', 3, 'Nested reveal. Close the first reveal before opening another.'],
  ];
  for (const [source, code, line, message] of cases) {
    for (const format of ['md', 'html']) {
      for (const lineEnding of ['\n', '\r\n']) {
        assert.deepEqual(compile(source.replaceAll('\n', lineEnding), { format }), {
          output: null, diagnostics: [{ code, line, column: 1, message }],
        });
      }
    }
  }
});

test('HTML escapes author markup and only allows navigable HTTP(S), mailto and relative URLs', () => {
  const source = `# Title </title><script>alert(1)</script>

Text <a onclick="alert(2)">literal</a> and <script>x < y</script>.

[bad](javascript:alert(1)) [encoded](java&#x73;cript&colon;alert%281%29)
[control](java&#10;script:alert%281%29) [data](data:text/html,x) [file](file:///etc/passwd)
[ok](https://example.com/x?a=1&amp;b=2 'say "hello"')
[email](mailto:test@example.com) [local](../guide.html#section)
![bad image](javascript:alert%281%29) ![good image](https://example.com/image.png)

:::reveal </summary><img src=x onerror=alert(1)>
==</details><svg onload=alert(1)>==
:::
`;
  const html = success(source, 'html');
  assert.doesNotMatch(html, /<(?:script|svg|img)\b|<a [^>]*\bonclick=|href="(?:javascript|data|file):/i);
  assert.match(html, /<title>Title &lt;\/title&gt;&lt;script&gt;alert\(1\)&lt;\/script&gt;<\/title>/);
  assert.match(html, /&lt;a onclick=&quot;alert\(2\)&quot;&gt;literal&lt;\/a&gt;/);
  assert.match(html, /&lt;script&gt;x &lt; y&lt;\/script&gt;/);
  assert.match(html, /href="https:\/\/example\.com\/x\?a=1&amp;b=2" title="say &quot;hello&quot;"/);
  assert.match(html, /href="mailto:test@example\.com"/);
  assert.match(html, /href="\.\.\/guide\.html#section"/);
  assert.match(html, /<a href="https:\/\/example\.com\/image\.png">good image<\/a>/);
  assert.match(html, /<summary>&lt;\/summary&gt;&lt;img/);
  assert.match(html, /<mark>&lt;\/details&gt;&lt;svg onload=alert\(1\)&gt;<\/mark>/);
  assert.match(success(source, 'md'), /\[bad\]\(javascript:alert\(1\)\)/);
});

test('reference links resolve across reveal boundaries', () => {
  const source = '[outside][ref]\n\n:::reveal References\n\n[ref]: /inside\n\n[inside][other]\n:::\n\n[other]: /outside\n';
  const html = article(success(source, 'html'));
  assert.match(html, /href="\/inside">outside<\/a>/);
  assert.match(html, /href="\/outside">inside<\/a>/);
});
