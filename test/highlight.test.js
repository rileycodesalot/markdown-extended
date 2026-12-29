import test from 'node:test'
import assert from 'node:assert/strict'
import { inner, md } from './helpers.js'

test('ordinary Markdown and highlights work together', () => {
  assert.equal(inner('Set *retries* to ==zero==.'), '<p>Set <em>retries</em> to <mark>zero</mark>.</p>')
})

test('inline code stays literal', () => {
  assert.equal(inner('`==zero==`'), '<p><code>==zero==</code></p>')
  assert.equal(md('`==zero==`'), '`==zero==`')
})

const cases = [
  // name, source, expected HTML inside <p>, expected Markdown
  ['repeats', '==a== and ==b==', '<mark>a</mark> and <mark>b</mark>', '**a** and **b**'],
  ['inside a word', 'x==a==y', 'x<mark>a</mark>y', 'x**a**y'],
  ['single equals inside', '==a=b==', '<mark>a=b</mark>', '**a=b**'],
  ['Unicode', '==zéro 零 🎉==', '<mark>zéro 零 🎉</mark>', '**zéro 零 🎉**'],
  ['no recursive parsing', '==a *b* `c`==', '<mark>a *b* `c`</mark>', '**a \\*b\\* \\`c\\`**'],
  ['entity-like text', '==&lt; <b>==', '<mark>&amp;lt; &lt;b&gt;</mark>', '**\\&lt; \\<b>**'],
  ['snake case stays readable', '==max_retry_count==', '<mark>max_retry_count</mark>', '**max_retry_count**'],
  ['after an escaped backslash', '\\\\==a==', '\\<mark>a</mark>', '\\\\**a**'],
  ['second opener wins', '==a ==b==', '==a <mark>b</mark>', '==a **b**'],
  ['inside emphasis', '*x ==a==*', '<em>x <mark>a</mark></em>', '*x **a***'],
  // `x**(a)**y` is not bold in CommonMark, so edge punctuation moves outside.
  ['punctuation beside a word', 'x==(a)==y', 'x<mark>(a)</mark>y', 'x(**a**)y'],
  ['CJK quotes', 'これは==「重要」==です', 'これは<mark>「重要」</mark>です', 'これは「**重要**」です'],
  ['only punctuation beside a word', 'x==!==y', 'x<mark>!</mark>y', 'x!y'],
]
for (const [name, source, html, markdown] of cases) {
  test(`highlight: ${name}`, () => {
    assert.equal(inner(source), `<p>${html}</p>`)
    assert.equal(md(source), markdown)
  })
}

for (const source of [
  '====', '== ==', '==a', 'a==', '== a==', '==a ==', '===a==', '==a===', '===a===', 'a====b', 'x ==a\nb==',
]) {
  test(`stays literal: ${JSON.stringify(source)}`, () => {
    assert.equal(inner(source), `<p>${source}</p>`)
    assert.equal(md(source), source)
  })
}

test('a backslash before the opener suppresses the highlight', () => {
  assert.equal(inner('\\==a=='), '<p>==a==</p>')
  assert.equal(md('\\==a=='), '\\==a==')
})

test('Setext underlines keep their meaning', () => {
  assert.equal(inner('Title\n==\n\n==T==\n==='), '<h1>Title</h1>\n<h1><mark>T</mark></h1>')
  assert.equal(md('Title\n==\n\n==T==\n==='), 'Title\n==\n\n**T**\n===')
})

test('link destinations, image URLs, code and HTML attributes are literal', () => {
  for (const source of [
    '[x](/==a==)', '![x](/==a==.png)', '<https://e.com/==a==>', 'https://e.com/?q==a==', '[r]\n\n[r]: /==a== "==t=="',
    '    ==a==', '```\n==a==\n```', '~~~\n==a==\n~~~', '<b title="==a==">x</b>', '<div>\n==a==\n</div>',
  ]) {
    assert.equal(md(source), source)
    assert.doesNotMatch(inner(source), /<mark>/, source)
  }
})

test('highlights are found through every kind of container', () => {
  const source = [
    '# ==h== #', '', '> - 1. ==q==', '>   lazy ==l==', 'very ==v==', '', '-   a', '', '    ==b==', '', '\t==t==',
    '- [ ] ==task==', '', '| ==c== | d |', '|---|---|', '| `==x==` | ==p\\|q== |', '',
    '[a ==k==](/==u==) **s ==m==** ~~==d==~~ ![==alt==](/i.png)', '',
  ].join('\n')
  assert.equal(md(source), source.replace(/==(h|q|l|v|b|t|task|c|p\\\|q|k|m|d|alt)==/g, '**$1**'))
  assert.equal(inner(source).match(/<mark>/g).length, 12)
  assert.match(inner(source), /alt="alt"/)
})

test('a lazy line after a definition in a block quote is located', () => {
  assert.equal(md('> [r]: /u\n==a==\n\n==b=='), '> [r]: /u\n**a**\n\n**b**')
  assert.equal(md('> - [r]: /u\n    >  \n>==a=='), '> - [r]: /u\n    >  \n>**a**')
})

test('a Setext heading that starts with a line of Unicode spaces is located', () => {
  assert.equal(md('\u00a0\n  ==a==\n---'), '\u00a0\n  **a**\n---')
})
