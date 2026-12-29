import { Lexer } from 'marked'

/** The base dialect: GitHub Flavored Markdown as marked implements it. */
export const baseline = { gfm: true, breaks: false, pedantic: false }

const messages = {
  MDE001: 'Empty reveal title. Add a question after :::reveal.',
  MDE002: 'Unclosed reveal. Add a line containing ::: after the answer.',
  MDE003: 'Nested reveal. Close the outer reveal with ::: before this line, or move this one outside it.',
}

/**
 * Parse once. Returns marked's token tree, extended with two token types:
 *
 *   highlight { raw, text }
 *   reveal    { raw, title, tokens, start, bodyStart, bodyEnd, end }
 *
 * Reveal offsets index into the returned `source`, which has LF line endings
 * and no byte order mark. Neither change moves a line or column.
 */
export function parse(input) {
  const source = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const diagnostics = []
  const extensions = {
    block: topLevelOnly(revealTokenizer(source, diagnostics)),
    renderers: {},
    childTokens: {},
  }
  // Documents without a pair of equals signs skip the inline scan entirely.
  if (source.includes('==')) {
    extensions.inline = [highlightTokenizer]
    extensions.startInline = [findHighlight]
  }
  const tokens = new Lexer({ ...baseline, extensions }).lex(source)
  diagnostics.sort((a, b) => a.line - b.line)
  return { source, tokens, diagnostics }
}

/* ---- ==highlight== ---- */

// Exactly two equals signs, no space inside the delimiters, and content that
// contains single equals signs at most.
const HIGHLIGHT = /^==(?![=\s])((?:[^=\n]|=(?!=))*[^=\s])==(?!=)/

/** Tells marked where plain text must stop so the tokenizer gets a turn. */
function findHighlight(text) {
  return text.search(/(?<!=)==(?!=)/)
}

function highlightTokenizer(text, tokens) {
  // `text` starts mid-line, so a longer run shows up in the previous token.
  if (tokens.at(-1)?.raw.endsWith('=')) return
  const match = HIGHLIGHT.exec(text)
  if (match) return { type: 'highlight', raw: match[0], text: match[1] }
}

/* ---- :::reveal ---- */

/**
 * marked asks a block extension about every block through `block.some()`. It
 * also reads `block.length`, and when that is non-zero it stops restoring tabs
 * in fenced code inside list items, because an extension might own that code.
 * Reveals never match inside a list, so leave `length` undefined and keep the
 * baseline intact. The baseline test covers this.
 */
function topLevelOnly(tokenizer) {
  return { some: (visit) => visit(tokenizer) }
}

function revealTokenizer(source, diagnostics) {
  let outer = null // The reveal whose body is being tokenized: { tokens, end }.

  const report = (code, offset) => {
    const before = source.slice(0, offset).split('\n')
    diagnostics.push({ code, message: messages[code], line: before.length, column: before.at(-1).length + 1 })
  }

  return function reveal(rest, siblings) {
    // Lists and block quotes pass arrays of their own, so this means top level.
    if (siblings !== (outer ? outer.tokens : this.lexer.tokens)) return
    const opener = /^:::reveal(?:[ \t]*(?=\n|$)| [^\n]*)/.exec(rest)
    if (!opener) return

    const start = (outer ? outer.end : source.length) - rest.length
    // marked can split a paragraph that resembles a table. Still a paragraph.
    if (siblings.at(-1)?.type === 'paragraph' && start > 1 && source[start - 2] !== '\n') return

    if (outer) {
      report('MDE003', start)
      return
    }
    const title = opener[0].slice(':::reveal'.length).trim()
    if (!title) report('MDE001', start)

    const bodyStart = Math.min(start + opener[0].length + 1, source.length)
    const tokens = []
    let position = bodyStart
    for (;;) {
      const closer = findCloser(source, position)
      if (closer === -1) {
        report('MDE002', start)
        // What follows is ambiguous, so stop here instead of guessing.
        return { type: 'reveal', raw: rest, title, tokens: [] }
      }
      outer = { tokens, end: closer }
      this.lexer.blockTokens(source.slice(position, closer), tokens)
      outer = null

      const fence = enclosingFence(this.lexer, source, tokens.at(-1), closer)
      if (!fence) {
        const end = Math.min(closer + 4, source.length)
        return { type: 'reveal', raw: source.slice(start, end), title, tokens, start, bodyStart, bodyEnd: closer, end }
      }
      // That ::: was code. Take the whole fence and look for the next one.
      tokens[tokens.length - 1] = fence.token
      position = fence.end
    }
  }
}

/** Offset of the next line that is exactly `:::`. `from` is a line start. */
function findCloser(source, from) {
  for (let at = source.indexOf(':::', from); at !== -1; at = source.indexOf(':::', at + 1)) {
    const lineStart = at === from || source[at - 1] === '\n'
    if (lineStart && (at + 3 === source.length || source[at + 3] === '\n')) return at
  }
  return -1
}

/** If `last`, cut off at `closer`, is a fence that really runs past it, return the full fence. */
function enclosingFence(lexer, source, last, closer) {
  if (last?.type !== 'code' || last.codeBlockStyle === 'indented') return
  const start = closer - last.raw.length
  const token = lexer.tokenizer.fences(source.slice(start))
  if (token && start + token.raw.length > closer) return { token, end: start + token.raw.length }
}
