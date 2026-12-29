import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { compile } from '../src/index.js'
import { fixture } from './helpers.js'

const bin = fileURLToPath(new URL('../bin/mde.js', import.meta.url))
const example = fixture('examples/retries.mde')
const exported = fixture('examples/retries.md')
const broken = ':::reveal T\nx\n'

/** A temporary directory holding guide.mde, and a function to run mde in it. */
function workspace(t, source = example) {
  const cwd = fs.mkdtempSync(join(tmpdir(), 'mde-test-'))
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }))
  const path = (name) => join(cwd, name)
  fs.writeFileSync(path('guide.mde'), source)
  return {
    path,
    read: (name) => fs.readFileSync(path(name), 'utf8'),
    write: (name, data) => fs.writeFileSync(path(name), data),
    files: () => fs.readdirSync(cwd).sort(),
    mde: (...args) => {
      const { status, stdout, stderr } = spawnSync(process.execPath, [bin, ...args], { cwd, encoding: 'utf8' })
      return { status, stdout, stderr }
    },
  }
}

/** Run a command that must fail with `status` and leave every file as it was. */
function refuses(ws, status, pattern, ...args) {
  const snapshot = () => ws.files().map((f) => [f, fs.lstatSync(ws.path(f)).isFile() ? ws.read(f) : null])
  const before = snapshot()
  const result = ws.mde(...args)
  assert.equal(result.status, status, `${args.join(' ')}\n${result.stderr}`)
  assert.equal(result.stdout, '')
  assert.match(result.stderr, pattern)
  assert.doesNotMatch(result.stderr, /\n\s+at /, 'no stack trace')
  assert.deepEqual(snapshot(), before)
  return result
}

test('--help shows a useful example', (t) => {
  const { status, stdout, stderr } = workspace(t).mde('--help')
  assert.equal(status, 0)
  assert.equal(stderr, '')
  assert.match(stdout, /mde build guide\.mde --format html -o guide\.html/)
})

test('build writes just the document to stdout', (t) => {
  const ws = workspace(t)
  for (const format of ['html', 'md']) {
    const { output } = compile(example, { format })
    assert.deepEqual(ws.mde('build', 'guide.mde', '--format', format), { status: 0, stdout: output, stderr: '' })
  }
  assert.deepEqual(ws.files(), ['guide.mde'])
})

test('build creates a new file with -o or --output', (t) => {
  const ws = workspace(t)
  assert.equal(ws.mde('build', 'guide.mde', '--format', 'md', '-o', 'a.md').status, 0)
  assert.equal(ws.mde('build', 'guide.mde', '--format', 'html', '--output', 'a.html').status, 0)
  assert.equal(ws.read('a.md'), exported)
  assert.match(ws.read('a.html'), /^<!doctype html>/)
  assert.deepEqual(ws.files(), ['a.html', 'a.md', 'guide.mde'])
})

test('build keeps an existing file unless --replace is given', (t) => {
  const ws = workspace(t)
  ws.write('a.md', 'mine')
  fs.chmodSync(ws.path('a.md'), 0o640)
  refuses(ws, 2, /a\.md already exists.*--replace/, 'build', 'guide.mde', '--format', 'md', '-o', 'a.md')
  assert.equal(ws.mde('build', 'guide.mde', '--format', 'md', '-o', 'a.md', '--replace').status, 0)
  assert.equal(ws.read('a.md'), exported)
  assert.equal(fs.statSync(ws.path('a.md')).mode & 0o777, 0o640)
  assert.deepEqual(ws.files(), ['a.md', 'guide.mde'], 'no temporary file left')
})

test('--replace also creates a missing file', (t) => {
  const ws = workspace(t)
  assert.equal(ws.mde('build', 'guide.mde', '--format', 'md', '-o', 'a.md', '--replace').status, 0)
  assert.equal(ws.read('a.md'), exported)
})

test('an invalid document writes nothing, even with --replace', (t) => {
  const ws = workspace(t, broken)
  ws.write('a.md', 'mine')
  const line = /^guide\.mde:1:1 MDE002 Unclosed reveal\. Add a line containing ::: after the answer\.\n$/
  refuses(ws, 1, line, 'build', 'guide.mde', '--format', 'md')
  refuses(ws, 1, line, 'build', 'guide.mde', '--format', 'md', '-o', 'new.md')
  refuses(ws, 1, line, 'build', 'guide.mde', '--format', 'md', '-o', 'a.md', '--replace')
  refuses(ws, 1, line, 'check', 'guide.mde')
})

test('the source is protected from its aliases', (t) => {
  const ws = workspace(t)
  fs.linkSync(ws.path('guide.mde'), ws.path('hard.md'))
  fs.symlinkSync('guide.mde', ws.path('soft.md'))
  for (const extra of [[], ['--replace']]) {
    refuses(ws, 2, /same file as the source/, 'build', 'guide.mde', '--format', 'md', '-o', 'hard.md', ...extra)
    refuses(ws, 2, /symbolic link/, 'build', 'guide.mde', '--format', 'md', '-o', 'soft.md', ...extra)
    refuses(ws, 2, /must end in \.md/, 'build', 'guide.mde', '--format', 'md', '-o', 'guide.mde', ...extra)
  }
})

test('output symlinks are never followed', (t) => {
  const ws = workspace(t)
  ws.write('target.md', 'mine')
  fs.symlinkSync('target.md', ws.path('live.md'))
  fs.symlinkSync('missing.md', ws.path('dangling.md'))
  for (const name of ['live.md', 'dangling.md']) {
    for (const extra of [[], ['--replace']]) {
      refuses(ws, 2, /symbolic link/, 'build', 'guide.mde', '--format', 'md', '-o', name, ...extra)
    }
  }
})

test('unsuitable paths are file errors', (t) => {
  const ws = workspace(t)
  ws.write('README.md', '# mine')
  fs.mkdirSync(ws.path('dir.md'))
  fs.mkdirSync(ws.path('dir.mde'))
  fs.writeFileSync(ws.path('latin1.mde'), Buffer.from([0x63, 0x61, 0x66, 0xe9]))
  refuses(ws, 2, /README\.md.*must end in \.mde/, 'build', 'README.md', '--format', 'html')
  refuses(ws, 2, /README\.md.*must end in \.mde/, 'check', 'README.md')
  refuses(ws, 2, /missing\.mde/, 'check', 'missing.mde')
  refuses(ws, 2, /not a regular file/, 'check', 'dir.mde')
  refuses(ws, 2, /not valid UTF-8/, 'check', 'latin1.mde')
  refuses(ws, 2, /not a regular file/, 'build', 'guide.mde', '--format', 'md', '-o', 'dir.md', '--replace')
  refuses(ws, 2, /no\/such/, 'build', 'guide.mde', '--format', 'md', '-o', 'no/such/a.md')
  refuses(ws, 2, /not a regular file/, 'check', 'guide.mde', '--format', 'md', '--against', 'dir.md')
})

test('incorrect usage exits 2', (t) => {
  const ws = workspace(t)
  const cases = [
    [], ['publish'], ['build'], ['check'], ['build', 'guide.mde'], ['build', 'guide.mde', '--format', 'pdf'],
    ['build', 'guide.mde', 'b.mde', '--format', 'md'], ['build', 'guide.mde', '--format', 'md', '--replace'],
    ['build', 'guide.mde', '--format', 'html', '-o', 'a.md'], ['build', 'guide.mde', '--format', 'md', '-o', 'a.html'],
    ['build', 'guide.mde', '--format', 'md', '--against', 'a.md'], ['build', 'guide.mde', '--format', 'md', '--nope'],
    ['check', 'guide.mde', '--format', 'md'], ['check', 'guide.mde', '--against', 'a.md'],
    ['check', 'guide.mde', '-o', 'a.md'], ['check', 'guide.mde', '--format', 'md', '--against', 'a.html'],
  ]
  for (const args of cases) refuses(ws, 2, /\S/, ...args)
})

test('check validates without output', (t) => {
  assert.deepEqual(workspace(t).mde('check', 'guide.mde'), { status: 0, stdout: '', stderr: '' })
})

test('check compares both formats byte for byte', (t) => {
  const ws = workspace(t)
  for (const format of ['md', 'html']) {
    const file = `a.${format}`
    ws.mde('build', 'guide.mde', '--format', format, '-o', file)
    assert.equal(ws.mde('check', 'guide.mde', '--format', format, '--against', file).status, 0)
    ws.write(file, ws.read(file).replaceAll('\n', '\r\n'))
    refuses(ws, 1, /stale/, 'check', 'guide.mde', '--format', format, '--against', file)
  }
})

test('drift: a changed answer fails the check until the export is rebuilt', (t) => {
  const ws = workspace(t)
  const check = ['check', 'guide.mde', '--format', 'md', '--against', "it's published.md"]
  const missing = refuses(ws, 1, /it's published\.md is missing/, ...check)
  assert.doesNotMatch(missing.stderr, /--replace/)

  assert.equal(ws.mde('build', 'guide.mde', '--format', 'md', '-o', "it's published.md").status, 0)
  assert.equal(ws.mde(...check).status, 0)

  ws.write('guide.mde', example.replace('It prints **3**.', 'It prints **three**.'))
  const stale = refuses(ws, 1, /it's published\.md is stale.*guide\.mde/, ...check)

  // The suggested command works when pasted into a shell.
  const command = stale.stderr.split('\n').find((line) => line.startsWith('  '))
  assert.match(command, /--replace$/)
  const pasted = spawnSync('sh', ['-c', command], { cwd: ws.path('.'), encoding: 'utf8' })
  assert.equal(pasted.status, 0, pasted.stderr)
  assert.match(ws.read("it's published.md"), /It prints \*\*three\*\*/)
  assert.equal(ws.mde(...check).status, 0)
})

test('closing the output pipe early is not an error', (t) => {
  const ws = workspace(t, 'text\n\n'.repeat(100000))
  const piped = spawnSync('sh', ['-c', `"${process.execPath}" "${bin}" build guide.mde --format md | head -1`], { cwd: ws.path('.'), encoding: 'utf8' })
  assert.deepEqual([piped.stdout, piped.stderr], ['text\n', ''])
})
