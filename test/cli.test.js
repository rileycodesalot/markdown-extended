import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { linkSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../bin/mde.js', import.meta.url));
const retries = readFileSync(new URL('../examples/retries.mde', import.meta.url), 'utf8');

function workspace(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'mde-cli-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  writeFileSync(join(cwd, 'retries.mde'), retries);
  return {
    path: name => join(cwd, name),
    run: (...args) => spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' }),
    read: name => readFileSync(join(cwd, name), 'utf8'),
    list: () => readdirSync(cwd).sort(),
  };
}

function exit(result, code) {
  assert.ifError(result.error);
  assert.equal(result.status, code, result.stderr);
}

test('CLI help, stdout builds and independent file builds are deterministic', t => {
  const { run, read } = workspace(t);
  const help = run('--help');
  exit(help, 0);
  assert.match(help.stdout, /mde build examples\/retries\.mde --format md/);
  const stdout = run('build', 'retries.mde', '--format', 'html');
  exit(stdout, 0);
  assert.match(stdout.stdout, /^<!doctype html>/);
  assert.equal(stdout.stderr, '');
  for (const file of ['first.html', 'second.html']) {
    const result = run('build', 'retries.mde', '--format', 'html', '--output', file);
    exit(result, 0);
    assert.equal(result.stdout, '');
    assert.equal(read(file), stdout.stdout);
  }
  exit(run('check', 'retries.mde'), 0);
});

test('CI detects drift with check exits 0 → 1 → 0 and keeps both files intact', t => {
  const { run, read, path } = workspace(t);
  const build = (...args) => run('build', 'retries.mde', '--format', 'md', '-o', 'export.md', ...args);
  const check = () => run('check', 'retries.mde', '--format', 'md', '--against', 'export.md');
  const missing = check();
  exit(missing, 1);
  assert.match(missing.stderr, /Missing export: export\.md\. Regenerate with mde build/);
  exit(build(), 0);
  exit(check(), 0);
  const exportBefore = read('export.md');
  const changed = retries.replace('It prints', 'The console prints');
  writeFileSync(path('retries.mde'), changed);
  const stale = check();
  exit(stale, 1);
  assert.equal(stale.stdout, '');
  assert.equal(stale.stderr, 'Stale export: export.md. Regenerate with mde build retries.mde --format md -o export.md --replace.\n');
  assert.equal(read('retries.mde'), changed);
  assert.equal(read('export.md'), exportBefore);
  exit(build('--replace'), 0);
  assert.match(read('export.md'), /The console prints/);
  exit(check(), 0);
});

test('invalid input produces diagnostics and leaves no partial export', t => {
  const { run, read, path, list } = workspace(t);
  const invalid = retries.slice(0, -4).replaceAll('\n', '\r\n');
  writeFileSync(path('retries.mde'), invalid);
  const build = run('build', 'retries.mde', '--format', 'md', '-o', 'new.md');
  exit(build, 1);
  assert.equal(build.stdout, '');
  assert.equal(build.stderr, 'retries.mde:10:1 MDE002 Unclosed reveal. Add a line containing ::: after the answer.\n');
  assert.deepEqual(list(), ['retries.mde']);
  writeFileSync(path('existing.md'), 'keep');
  exit(run('build', 'retries.mde', '--format', 'md', '-o', 'existing.md', '--replace'), 1);
  assert.equal(read('existing.md'), 'keep');
  assert.equal(read('retries.mde'), invalid);
  assert.deepEqual(list(), ['existing.md', 'retries.mde']);
});

test('CLI protects regular files, input aliases and symlinks', t => {
  const { run, path, read, list } = workspace(t);
  writeFileSync(path('existing.md'), 'Keep me');
  linkSync(path('retries.mde'), path('hard.md'));
  symlinkSync('retries.mde', path('soft.md'));
  symlinkSync('missing-target.md', path('dangling.md'));
  mkdirSync(path('directory.md'));
  const build = (file, ...args) => run('build', 'retries.mde', '--format', 'md', '-o', file, ...args);
  const existing = build('existing.md');
  exit(existing, 2);
  assert.match(existing.stderr, /already exists: existing\.md/);
  for (const file of ['soft.md', 'dangling.md', 'directory.md']) {
    const result = build(file, '--replace');
    exit(result, 2);
    assert.match(result.stderr, /Output must be a regular file/);
  }
  for (const flags of [[], ['--replace']]) {
    const result = build('hard.md', ...flags);
    exit(result, 2);
    assert.match(result.stderr, /Output aliases the input file/);
  }
  exit(build('./retries.mde', '--replace'), 2);
  assert.equal(read('retries.mde'), retries);
  assert.equal(read('hard.md'), retries);
  assert.equal(read('soft.md'), retries);
  assert.equal(read('existing.md'), 'Keep me');
  assert.deepEqual(list(), ['dangling.md', 'directory.md', 'existing.md', 'hard.md', 'retries.mde', 'soft.md']);
});

test('CLI rejects unsupported paths and flag combinations', t => {
  const { run, path, list } = workspace(t);
  writeFileSync(path('README.md'), retries);
  for (const args of [
    ['build', 'README.md', '--format', 'md'],
    ['build', 'retries.mde', '--format', 'html', '-o', 'out.md'],
    ['build', 'retries.mde'],
    ['build', 'retries.mde', '--format', 'md', '--replace'],
    ['check', 'retries.mde', '--against', 'missing.md'],
    ['check', 'retries.mde', '--format', 'md'],
    ['check', 'retries.mde', '-o', 'out.md'],
    ['check', 'missing.mde'],
  ]) {
    const result = run(...args);
    exit(result, 2);
    assert.equal(result.stdout, '');
    assert.notEqual(result.stderr, '');
  }
  assert.deepEqual(list(), ['README.md', 'retries.mde']);
});
