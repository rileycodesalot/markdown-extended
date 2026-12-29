import test from 'node:test'
import assert from 'node:assert/strict'
import { Marked } from 'marked'
import { parseDocument } from 'htmlparser2'
import { compile } from '../src/index.js'
import { all, article, canonical, fixture, inner, md, page, text, valid } from './helpers.js'

const plain = fixture('test/fixtures/plain.md')

test('plain Markdown matches the configured marked baseline', () => {
  const baseline = new Marked({ gfm: true, breaks: false, pedantic: false }).parse(plain)
  assert.equal(inner(plain), canonical(baseline))
})

test('plain Markdown is exported byte for byte', () => {
  assert.equal(md(plain), plain)
})

test('empty input compiles', () => {
  assert.equal(md(''), '')
  assert.equal(inner(''), '')
  assert.equal(text(all(page(''), 'title')[0]), 'Untitled document')
})

test('the page shell is complete and self-contained', () => {
  const html = valid('# A ==b== `c` & </title><script>x</script>\n\ntext', 'html')
  assert.match(html, /^<!doctype html>\n<html lang="en">/)
  assert.match(html, /<meta charset="utf-8">/)
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1">/)
  const root = page('# A ==b== `c` & </title><script>x</script>\n\ntext')
  assert.equal(text(all(root, 'title')[0]), 'A b c & </title><script>x</script>')
  for (const tag of ['script', 'link', 'img', 'iframe']) assert.equal(all(root, tag).length, 0)
  assert.doesNotMatch(html, /url\(|@import/)
})

test('source HTML is shown as text, including closing-tag injection', () => {
  const source = '</article></main><script>alert(1)</script>\n\nx <img src=x onerror=alert(1)> <pre> 1 < 2 <b\n\n:::reveal </summary><script>\n</details><style>*{}</style>\n:::\n'
  const root = page(source)
  assert.equal(all(root, 'article').length, 1)
  for (const tag of ['script', 'img', 'b', 'pre']) assert.equal(all(root, tag).length, 0, tag)
  assert.equal(all(root, 'style').length, 1, 'only the shell style')
  const shown = text(article(source))
  for (const piece of ['</article></main><script>alert(1)</script>', '<img src=x onerror=alert(1)> <pre> 1 < 2 <b', '</details><style>*{}</style>']) {
    assert.ok(shown.includes(piece), piece)
  }
  assert.equal(text(all(root, 'summary')[0]), '</summary><script>')
})

test('only http, https, mailto and relative URLs survive', () => {
  const hrefs = (url) => all(article(`[x](${url})`), 'a')[0]?.attribs.href
  for (const url of ['https://e.com/', 'http://e.com/', 'mailto:a@e.com', '/a', 'a/b.md#c', '#d']) assert.equal(hrefs(url), url)
  for (const url of [
    'javascript:alert(1)', 'JaVaScRiPt:alert(1)', '&#106;avascript:alert(1)', 'java&#10;script:alert(1)', '&#1;javascript:alert(1)',
    'vbscript:x', 'data:text/html,x', 'file:///etc/passwd', '//e.com/x',
  ]) assert.equal(hrefs(url), undefined, url)
  const image = all(article('![a](data:image/svg+xml,x) ![b](mailto:x) ![c](/c.png)'), 'img')
  assert.deepEqual(image.map((n) => n.attribs.src), [undefined, undefined, '/c.png'])
})

test('attributes cannot be broken out of', () => {
  const source = '[x](/a"onclick="y "t\\" onclick=\\"y") ![a" onerror="y](/i.png)\n\n```js" onclick="y\nz\n```'
  const allowed = new Set(['href', 'title', 'src', 'alt', 'class'])
  for (const tag of ['a', 'img', 'code']) {
    for (const node of all(article(source), tag)) {
      for (const name of Object.keys(node.attribs)) assert.ok(allowed.has(name), name)
    }
  }
})

test('API misuse throws instead of guessing', () => {
  assert.throws(() => compile('x', { format: 'pdf' }), TypeError)
  assert.throws(() => compile('x'), TypeError)
  assert.throws(() => compile(null, { format: 'md' }), TypeError)
})

test('generated documents: every highlight is located and other bytes survive', () => {
  // Seeded, so a failure is reproducible.
  let seed = Number(process.env.MDE_FUZZ_SEED ?? 7)
  const pick = (list) => list[(seed = (seed * 48271) % 2147483647) % list.length]
  const parts = [
    '==hi==', '==hi==', '`==no==`', 'word', 'a | b', '|---|---|', '[t ==hi==](/u)', '**s ==hi==**', '~~==hi==~~', '\\', '<b>', '===', '---',
    '```', '~~~', '> ', '>', '- ', '* ', '1. ', '10) ', '# ', '- [ ] ', '    ', '  ', '\t', ' ', '\n', '\n', '\n', '\n\n', '\n> ', '\n- ', '\n  ',
    '[r]: /u\n', '<div>\n', '&amp;', '*', '_', ':::', '  \n', '|', '\u00a0',
  ]
  const rounds = Number(process.env.MDE_FUZZ_ROUNDS ?? 5000)
  for (let i = 0; i < rounds; i++) {
    let source = ''
    for (let n = 1 + (seed % 14); n > 0; n--) source += pick(parts)
    let result
    try {
      result = compile(source, { format: 'md' })
    } catch (error) {
      assert.fail(`${JSON.stringify(source)}: ${error.message}`)
    }
    assert.deepEqual(result.diagnostics, [])
    // Only delimiters and escapes may differ, and each highlight uses up four equals signs.
    const letters = (value) => value.replace(/[*=\\]/g, '')
    const equals = (value) => value.split('=').length - 1
    const marks = all(article(source), 'mark').length
    assert.equal(letters(result.output), letters(source))
    assert.equal(equals(source) - equals(result.output), marks * 4, JSON.stringify(source))
    if (!marks) assert.equal(result.output, source)
  }
})

test('escaped titles and highlights read as the same text in a Markdown viewer', () => {
  const marked = new Marked({ gfm: true })
  const samples = [
    'a*b*c', '**x**', '_x_ y_z_ __init__', '`code` ``', '[a](b) [c] ![d](e)', '~~x~~ ~y~', '<b>x</b> <!-- y --> <https://e.com>',
    '&amp; &#35; & &x', 'https://e.com/a_b_c www.e.com me@e.com', 'back\\slash \\* \\', '1. x', '# x', '(x)', '"quoted"', '「x」', '$x$ #1 |',
  ]
  const shown = (markdown) => text(parseDocument(marked.parse(markdown))).trim()
  for (const sample of samples) {
    assert.equal(shown(md(`:::reveal ${sample}\n:::`)), sample)
    assert.equal(shown(md(`==${sample}==`)), sample)
    assert.equal(shown(md(`x==${sample}==y`)), `x${sample}y`)
    assert.doesNotMatch(marked.parse(md(`==${sample}==`)), /<(a|code|em|del|img|b)\b/)
  }
})
