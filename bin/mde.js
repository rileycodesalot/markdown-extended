#!/usr/bin/env node
import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { link, lstat, open, rename, unlink } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { compile } from '../src/index.js';

const help = `Markdown Extended (MDE)

Usage:
  mde build <source.mde> --format html|md [-o <file> [--replace]]
  mde check <source.mde> [--format html|md --against <file>]
  mde --help

Example:
  mde build examples/retries.mde --format md -o retries.md
  mde check examples/retries.mde --format md --against retries.md

Exit codes: 0 success, 1 invalid source or missing/stale export, 2 usage or file error.
`;

function parseCommand(args) {
  const { positionals, values } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      format: { type: 'string' },
      output: { type: 'string', short: 'o' },
      replace: { type: 'boolean' },
      against: { type: 'string' },
    },
  });
  const [command, source] = positionals;
  if (!['build', 'check'].includes(command) || positionals.length !== 2) {
    throw new Error('Expected build or check and one .mde input. Run mde --help for usage.');
  }
  const { format, output, replace, against } = values;
  if (extname(source) !== '.mde') throw new Error('Input must have a .mde extension.');
  if (format !== undefined && !['html', 'md'].includes(format)) {
    throw new Error('Choose --format html or --format md.');
  }
  if (command === 'build') {
    if (!format || against !== undefined || (replace && output === undefined)) {
      throw new Error('Build needs --format. Use --replace with --output, and --against with check.');
    }
    if (output !== undefined && extname(output) !== `.${format}`) {
      throw new Error(`Output must have a .${format} extension.`);
    }
  } else if (output !== undefined || replace || (format === undefined) !== (against === undefined)) {
    throw new Error('Check accepts --format and --against together. Use --output and --replace with build.');
  }
  return { command, source, format, output, replace, against };
}

async function readRegular(path) {
  const file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    const stat = await file.stat({ bigint: true });
    if (!stat.isFile()) throw new Error(`Expected a regular file at ${path}.`);
    return { stat, bytes: await file.readFile() };
  } finally {
    await file.close();
  }
}

async function outputStat(path) {
  try {
    return await lstat(path, { bigint: true });
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

function sameFile(a, b) {
  return a.dev === b.dev && a.ino === b.ino;
}

function validateOutput(path, current, input, replace) {
  if (!current) return;
  if (!current.isFile()) throw new Error(`Output must be a regular file and cannot be a symlink: ${path}`);
  if (sameFile(current, input)) throw new Error(`Output aliases the input file: ${path}`);
  if (!replace) throw new Error(`Output already exists: ${path}. Use --replace to update it intentionally.`);
}

async function writeOutput(path, output, input, replace) {
  const destination = resolve(path);
  const original = await outputStat(destination);
  validateOutput(path, original, input, replace);

  const temporary = join(dirname(destination), `.mde-${randomUUID()}.tmp`);
  const file = await open(temporary, 'wx', original ? Number(original.mode & 0o777n) : 0o666);
  try {
    try {
      await file.writeFile(output, 'utf8');
    } finally {
      await file.close();
    }

    if (!original) {
      // link installs a completed file atomically and fails if the name exists.
      await link(temporary, destination);
    } else {
      const current = await outputStat(destination);
      validateOutput(path, current, input, replace);
      if (!current || !sameFile(original, current) || current.ctimeNs !== original.ctimeNs) {
        throw new Error(`Output changed during build: ${path}. Retry after checking the file.`);
      }
      await rename(temporary, destination);
    }
  } finally {
    try {
      await unlink(temporary);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
}

function regeneration({ source, against, format }) {
  const quote = value => /^[\w./-]+$/u.test(value) && !value.startsWith('-')
    ? value
    : "'" + resolve(value).replaceAll("'", "'\\''") + "'";
  return `Regenerate with mde build ${quote(source)} --format ${format} -o ${quote(against)} --replace.`;
}

async function main(args) {
  if (args.length === 1 && args[0] === '--help') {
    process.stdout.write(help);
    return 0;
  }

  const options = parseCommand(args);
  const { command, source, format, output, replace, against } = options;
  const input = await readRegular(source);
  const document = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(input.bytes);
  const result = compile(document, { format: format ?? 'md' });
  if (result.diagnostics.length) {
    for (const diagnostic of result.diagnostics) {
      const { code, message, line, column } = diagnostic;
      console.error(`${source}:${line}:${column} ${code} ${message}`);
    }
    return 1;
  }

  if (command === 'build') {
    if (output !== undefined) await writeOutput(output, result.output, input.stat, replace);
    else process.stdout.write(result.output);
  } else if (against !== undefined) {
    let comparison;
    try {
      comparison = await readRegular(against);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      console.error(`Missing export: ${against}. ${regeneration(options)}`);
      return 1;
    }
    if (!comparison.bytes.equals(Buffer.from(result.output))) {
      console.error(`Stale export: ${against}. ${regeneration(options)}`);
      return 1;
    }
  }
  return 0;
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  console.error(`mde: ${error.message}`);
  process.exitCode = 2;
}
