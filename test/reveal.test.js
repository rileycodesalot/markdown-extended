import test from 'node:test'
import assert from 'node:assert/strict'
import { compile } from '../src/index.js'
import { all, article, fixture, inner, md, page, problems, text } from './helpers.js'

const example = fixture('examples/retries.mde')

test('the example exports exactly the hand-written Markdown', () => {
  assert.equal(md(example), fixture('examples/retries.md'))
})

test('the example page has the expected structure, text, order and code', () => {
  const root = article(example)
  const top = root.children.filter((n) => n.type === 'tag')
  assert.deepEqual(top.map((n) => n.name), ['h1', 'p', 'pre', 'details'])
  assert.equal(text(top[0]), 'Why does zero become three?')
  assert.equal(text(all(top[1], 'mark')[0]), 'zero')
  const details = top[3]
  assert.deepEqual(details.attribs, {}, 'initially closed')
  const body = details.children.filter((n) => n.type === 'tag')
  assert.deepEqual(body.map((n) => n.name), ['summary', 'p', 'p', 'pre'])
  assert.equal(text(body[0]), 'What gets printed?')
  assert.match(text(body[1]), /^It prints 3\. The logical OR/)
  assert.deepEqual(all(root, 'pre').map(text), [
    'const settings = { retries: 0 }\nconsole.log(settings.retries || 3)\n',
    'console.log(settings.retries ?? 3) // 0\n',
  ])
})

test('one changed answer changes both exports', () => {
  const changed = example.replace('It prints **3**.', 'It prints **three**.')
  assert.match(md(changed), /It prints \*\*three\*\*\./)
  assert.match(text(article(changed)), /It prints three\./)
})

test('the body supports lists, code, highlights and several paragraphs', () => {
  const source = ':::reveal T\n- a ==b==\n\n  ```\n  :::\n  ```\n\npara\n:::\n'
  assert.equal(md(source), '**T**\n\n- a **b**\n\n  ```\n  :::\n  ```\n\npara\n')
  const details = all(article(source), 'details')[0]
  assert.equal(text(all(details, 'code')[0]), ':::\n')
  assert.equal(text(all(details, 'mark')[0]), 'b')
})

test('a closer inside a backtick or tilde fence never ends a reveal', () => {
  const body = '```md\n:::reveal X\n==y==\n:::\n```\nmid\n~~~~\n~~~\n:::\n~~~~\n'
  assert.equal(md(`:::reveal T\n${body}:::\nafter\n`), `**T**\n\n${body}\nafter\n`)
  const root = article(`:::reveal T\n${body}:::\nafter\n`)
  assert.deepEqual(all(root, 'pre').map(text), [':::reveal X\n==y==\n:::\n', '~~~\n:::\n'])
  assert.equal(text(root.children.filter((n) => n.type === 'tag').at(-1)), 'after')
})

test('a closer ends whatever non-fence block is open', () => {
  for (const body of ['- a', '- ```\n  x', '- ```\n  x\n  ```', '> q', '<div>', '<!-- open', '| a |\n|---|\n| b |', '    code']) {
    const root = article(`:::reveal T\n${body}\n:::\n\nafter`)
    assert.deepEqual(root.children.filter((n) => n.type === 'tag').map((n) => n.name), ['details', 'p'], body)
    assert.equal(md(`:::reveal T\n${body}\n:::\n\nafter`), `**T**\n\n${body}\n\nafter`)
  }
})

test('spacing around a reveal', () => {
  assert.equal(md('# H\n:::reveal  T \n\n \nbody\n\n:::'), '# H\n**T**\n\nbody\n\n')
  assert.equal(md(':::reveal A\na\n:::\n:::reveal B\nb\n:::\n'), '**A**\n\na\n\n**B**\n\nb\n')
  assert.equal(md(':::reveal T\n:::\nafter'), '**T**\n\nafter')
  assert.equal(md(':::reveal T\n    code\n:::\n'), '**T**\n\n    code\n')
})

test('titles are plain text, escaped for each output', () => {
  const source = ':::reveal Is *a* <b> && ==c== &amp; "d"?\nx\n:::\n'
  assert.equal(text(all(article(source), 'summary')[0]), 'Is *a* <b> && ==c== &amp; "d"?')
  assert.equal(md(source), '**Is \\*a\\* \\<b> && ==c== \\&amp; "d"?**\n\nx\n')
})

test('the :::reveal line wins over a table or Setext reading', () => {
  assert.equal(md(':::reveal T\n---\nx\n:::\n'), '**T**\n\n---\nx\n')
  assert.equal(all(article(':::reveal a | b\n---|---\n:::\n'), 'summary').length, 1)
})

test('reference definitions work across a reveal boundary', () => {
  const root = article('[a]\n\n:::reveal T\n[b]\n\n[a]: /a\n:::\n\n[b]: /b\n')
  assert.deepEqual(all(root, 'a').map((a) => a.attribs.href), ['/a', '/b'])
})

test('text that only resembles a reveal is ordinary Markdown', () => {
  for (const source of [
    ':::', 'a\n\n:::\n\nb', ':::note Title\npara\n\n:::\n\nnext', ':::revealing x\n\ny', ' :::reveal T\n\nx',
    'para\n:::reveal T\nmore', '- a\n\n  :::reveal T\n\n  x\n', '> :::reveal T\n> x\n> :::', '```\n:::reveal T\n```',
    '\\:::reveal T', '::::reveal T', ':::Reveal T', '    :::reveal T',
  ]) {
    assert.equal(md(source), source)
    assert.equal(all(article(source), 'details').length, 0, source)
  }
  assert.equal(all(article(':::note T\n\nnext'), 'p').length, 2)
})

test('an unclosed reveal is reported at its opener in the original file', () => {
  const broken = example.slice(0, example.lastIndexOf(':::'))
  const expected = [{
    code: 'MDE002', message: 'Unclosed reveal. Add a line containing ::: after the answer.', line: 10, column: 1,
  }]
  for (const source of [broken, broken.replaceAll('\n', '\r\n'), `\uFEFF${broken}`]) {
    for (const format of ['html', 'md']) {
      assert.deepEqual(compile(source, { format }), { output: null, diagnostics: expected })
    }
  }
})

test('only an exact ::: line closes a reveal', () => {
  for (const closer of [' :::', '::: ', '::::', ':::x', '```\n:::']) {
    assert.deepEqual(problems(`:::reveal T\nx\n\n${closer}`), ['MDE002 1:1'], closer)
  }
})

test('empty titles and nested reveals are reported together, in source order', () => {
  assert.deepEqual(problems(':::reveal\nx\n:::'), ['MDE001 1:1'])
  assert.deepEqual(problems('\n:::reveal  \t\nx\n:::\n\n:::reveal A\nx\n\n:::reveal B\ny\n:::\n:::'), ['MDE001 2:1', 'MDE003 9:1'])
})

test('CRLF and CR input becomes LF in both outputs', () => {
  for (const eol of ['\r\n', '\r']) {
    const source = example.replaceAll('\n', eol)
    assert.equal(md(source), md(example))
    assert.equal(inner(source), inner(example))
  }
})

test('deterministic output, with no MDE markup left in the Markdown', () => {
  for (const format of ['html', 'md']) {
    assert.deepEqual(compile(example, { format }), compile(example, { format }))
  }
  assert.doesNotMatch(md(example), /:::|==|<details/)
})

test('headings hidden in a reveal do not leak into the page title', () => {
  assert.equal(text(all(page(':::reveal Q\n# Spoiler\n:::\n\n# Real'), 'title')[0]), 'Real')
})
