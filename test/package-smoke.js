// Pack the project, install the tarball in an empty directory, and use it the
// way a consumer would. Needs the npm registry, so it is not part of `npm test`.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const cwd = mkdtempSync(join(tmpdir(), 'mde-smoke-'))
const run = (command, args, options) => execFileSync(command, args, { cwd, encoding: 'utf8', ...options })
try {
  const [{ filename }] = JSON.parse(run('npm', ['pack', '--json', '--pack-destination', cwd], { cwd: root }))
  run('npm', ['init', '--yes'])
  run('npm', ['install', '--no-audit', '--no-fund', `./${filename}`])
  copyFileSync(join(root, 'examples/retries.mde'), join(cwd, 'retries.mde'))
  const expected = readFileSync(join(root, 'examples/retries.md'), 'utf8')

  assert.equal(run('npx', ['--no-install', 'mde', 'build', 'retries.mde', '--format', 'md']), expected)
  const library = `
    import { readFileSync } from 'node:fs'
    import { compile } from 'markdown-extended'
    process.stdout.write(compile(readFileSync('retries.mde', 'utf8'), { format: 'md' }).output)`
  assert.equal(run(process.execPath, ['--input-type=module', '--eval', library]), expected)
  console.log(`${filename}: the installed CLI and library entry both work.`)
} finally {
  rmSync(cwd, { recursive: true, force: true })
}
