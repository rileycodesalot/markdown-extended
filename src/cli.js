import { basename, dirname, join, relative } from 'node:path'
import { randomBytes } from 'node:crypto'
import * as fs from 'node:fs'
import { parseArgs } from 'node:util'
import { compile } from './index.js'

const OK = 0
const INVALID = 1 // Invalid document, or a missing or stale export.
const MISUSE = 2 // Incorrect usage, or any other file error.

const help = `Usage:
  mde build <file.mde> --format <html|md> [-o <path>] [--replace]
  mde check <file.mde> [--format <html|md> --against <path>]

Build one readable .mde file into an interactive offline HTML page or portable
Markdown, and check that a published export still matches its source.

Options:
  --format <html|md>   Output format
  -o, --output <path>  Write to a new file instead of stdout
  --replace            Let -o replace an existing file
  --against <path>     Compare this export with a fresh build. Writes nothing
  -h, --help           Show this help

Example:
  mde build guide.mde --format html -o guide.html

Exit codes:
  0  Success
  1  Invalid document, or a missing or stale export
  2  Incorrect usage, or a file error
`

/** An expected failure, shown to the user without a stack trace. */
class CliError extends Error {
  constructor(message, status = MISUSE) {
    super(message)
    this.status = status
  }
}

/** Run one command and return its exit code. */
export function main(argv) {
  try {
    const { command, input, options } = readArguments(argv)
    if (options.help) process.stdout.write(help)
    else if (command === 'build') build(input, options)
    else check(input, options)
    return OK
  } catch (error) {
    // Parse and filesystem errors carry a code and a readable message.
    // Anything else is a bug: show the stack, but never exit 1, which means "stale".
    const expected = error instanceof CliError || error.code
    process.stderr.write(`${expected ? error.message : error.stack}\n`)
    return error.status ?? MISUSE
  }
}

function readArguments(argv) {
  const { values: options, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      format: { type: 'string' },
      output: { type: 'string', short: 'o' },
      replace: { type: 'boolean' },
      against: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  })
  if (options.help) return { options }

  const usage = (condition, message) => {
    if (!condition) throw new CliError(`${message}\nRun with --help for usage.`)
  }
  const [command, input, ...extra] = positionals
  const { format, output, replace, against } = options
  usage(command === 'build' || command === 'check', command ? `Unknown command: ${command}` : 'Expected a command: build or check.')
  usage(input && !extra.length, `${command} takes exactly one .mde file.`)
  usage(format === undefined || format === 'html' || format === 'md', '--format must be html or md.')
  if (command === 'build') {
    usage(format, 'build needs --format html or --format md.')
    usage(against === undefined, '--against only works with check.')
    usage(!replace || output !== undefined, '--replace needs -o or --output.')
  } else {
    usage(output === undefined && !replace, 'check never writes, so it does not take --output or --replace.')
    usage((format === undefined) === (against === undefined), 'Use --format and --against together.')
  }
  usage(input.endsWith('.mde'), `${input}: the source must end in .mde.`)
  const target = output ?? against
  usage(target === undefined || target.endsWith(`.${format}`), `${target}: a ${format} export must end in .${format}.`)
  return { command, input, options }
}

function build(input, { format, output, replace }) {
  const source = readRegularFile(input)
  const document = compileFile(input, source, format)
  if (output === undefined) process.stdout.write(document)
  else writeExport(output, document, source.stat, replace)
}

function check(input, { format, against }) {
  const document = compileFile(input, readRegularFile(input), format ?? 'html')
  if (against === undefined) return

  let published
  try {
    published = readRegularFile(against).bytes
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    throw new CliError(`${against} is missing. Create it with:\n  ${buildCommand(input, format, against)}`, INVALID)
  }
  if (!published.equals(Buffer.from(document))) {
    throw new CliError(
      `${against} is stale: it does not match a fresh build of ${input}. Update it with:\n  ${buildCommand(input, format, against)} --replace`,
      INVALID,
    )
  }
}

function compileFile(path, { bytes }, format) {
  let source
  try {
    source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  } catch {
    throw new CliError(`${path}: not valid UTF-8.`)
  }
  const { output, diagnostics } = compile(source, { format })
  if (diagnostics.length) {
    const lines = diagnostics.map((d) => `${path}:${d.line}:${d.column} ${d.code} ${d.message}`)
    throw new CliError(lines.join('\n'), INVALID)
  }
  return output
}

function readRegularFile(path) {
  const stat = fs.statSync(path)
  if (!stat.isFile()) throw new CliError(`${path}: not a regular file.`)
  return { bytes: fs.readFileSync(path), stat }
}

function writeExport(path, document, sourceStat, replace) {
  // lstat looks at the path itself, so a symbolic link is seen, not followed.
  const existing = fs.lstatSync(path, { throwIfNoEntry: false })
  if (!existing) {
    createFile(path, document)
    return
  }
  if (existing.isSymbolicLink()) throw new CliError(`${path}: refusing to write through a symbolic link.`)
  if (!existing.isFile()) throw new CliError(`${path}: not a regular file.`)
  if (existing.dev === sourceStat.dev && existing.ino === sourceStat.ino) {
    throw new CliError(`${path}: this is the same file as the source.`)
  }
  if (!replace) throw new CliError(`${path} already exists. Add --replace to update it.`)

  // Renaming within one directory is atomic: readers see the old or new file.
  const temporary = join(dirname(path), `.${basename(path)}.${randomBytes(6).toString('hex')}.tmp`)
  createFile(temporary, document, existing.mode)
  try {
    fs.renameSync(temporary, path)
  } catch (error) {
    fs.unlinkSync(temporary)
    throw error
  }
}

/** Create a file that must not exist yet, and leave nothing behind on failure. */
function createFile(path, document, mode) {
  const file = fs.openSync(path, 'wx')
  try {
    fs.writeFileSync(file, document)
    if (mode !== undefined) fs.fchmodSync(file, mode)
    fs.fsyncSync(file)
  } catch (error) {
    fs.unlinkSync(path)
    throw error
  } finally {
    fs.closeSync(file)
  }
}

/** A build command the user can paste, matching how this process was started. */
function buildCommand(input, format, output) {
  const script = process.argv[1]
  const program = script.endsWith('.js') ? `node ${quote(relative('.', script))}` : 'npx mde'
  return `${program} build ${quote(input)} --format ${format} -o ${quote(output)}`
}

const quote = (text) => (/^[\w./-]+$/.test(text) ? text : `'${text.replaceAll("'", `'\\''`)}'`)
