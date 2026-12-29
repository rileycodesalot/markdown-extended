/**
 * Write portable Markdown by editing the original source.
 *
 * Only recognised spans are replaced; every other byte is copied. Reveals
 * carry their own offsets. marked does not record offsets for highlights, so
 * `locate` works them out from the token tree.
 */
export function renderMarkdown({ source, tokens }) {
  const edits = []
  editReveals(source, tokens, edits)
  if (source.includes('==')) editHighlights(source, tokens, edits)

  let output = ''
  let position = 0
  for (const { start, end, text } of edits.sort((a, b) => a.start - b.start)) {
    output += source.slice(position, start) + text
    position = end
  }
  return output + source.slice(position)
}

/**
 * Backslash-escape text so Markdown shows it literally. Characters that would
 * be harmless where they stand are left alone to keep the source readable.
 */
export function escapeMarkdown(text) {
  return text
    .replace(/[\\`*[\]~]|(?<![\p{L}\p{N}])_|_(?![\p{L}\p{N}])|<(?=[a-z/!?])|&(?=#?\w+;)/giu, '\\$&')
    .replace(/:(?=\/\/)|(?<=\bwww)\.|@/gi, '\\$&') // GFM links bare URLs and emails.
}

function editReveals(source, tokens, edits) {
  for (const token of tokens) {
    if (token.type !== 'reveal') continue
    const { title, start, bodyStart, bodyEnd, end } = token
    const body = source.slice(bodyStart, bodyEnd)
    const blank = /^(?:[ \t]*\n)*/.exec(body)[0].length
    const isEmpty = blank === body.length
    edits.push({ start, end: bodyStart + blank, text: `**${escapeMarkdown(title)}**\n${isEmpty ? '' : '\n'}` })
    // Without a blank line, the next paragraph would join the answer.
    const touchesNext = end < source.length && source[end] !== '\n'
    edits.push({ start: bodyEnd, end, text: touchesNext ? '\n' : '' })
  }
}

function editHighlights(source, tokens, edits) {
  for (const { token, start, end, inTable } of locate(source, tokens)) {
    // Edge punctuation next to a word stops ** from opening or closing, so
    // x==(a)==y becomes x(**a**)y. The text is intact and the bold works.
    const before = joinsWord(source.slice(Math.max(0, start - 2), start).match(/.$/su)?.[0])
    const after = joinsWord(source.slice(end, end + 2).match(/^./su)?.[0])
    let [lead, core, tail] = ['', token.text, '']
    if (before) [lead, core] = splitAt(core, /^[\p{P}\p{S}\s]*/u.exec(core)[0].length)
    if (after) [core, tail] = splitAt(core, core.length - trailingPunctuation(core))
    const escape = (text) => (inTable ? escapeMarkdown(text).replaceAll('|', '\\|') : escapeMarkdown(text))
    edits.push({ start, end, text: escape(lead) + (core && `**${escape(core)}**`) + escape(tail) })
  }
}

const splitAt = (text, index) => [text.slice(0, index), text.slice(index)]
const joinsWord = (char) => char !== undefined && !/[\p{P}\s]/u.test(char)

function trailingPunctuation(text) {
  let length = 0
  for (const char of [...text].reverse()) {
    if (!/[\p{P}\p{S}\s]/u.test(char)) break
    length += char.length
  }
  return length
}

/**
 * Find each highlight's offsets in the source.
 *
 * Containers strip indentation and `>` markers from the front of lines before
 * tokenizing what is inside, but they never add, drop or join lines, and never
 * touch the end of one. So a block's position is tracked as a line number, and
 * its text is lined up from the right-hand side.
 */
function* locate(source, tokens) {
  const lines = source.split('\n')
  const offsets = []
  let offset = 0
  for (const line of lines) {
    offsets.push(offset)
    offset += line.length + 1
  }

  /** Source offsets for the start of each line of a text block. */
  function textLines(token, line) {
    const raw = token.raw.split('\n')
    // Heading text is trimmed, which can remove a first line of Unicode spaces.
    while (token.type === 'heading' && !raw[0].trim()) {
      raw.shift()
      line++
    }
    return token.text.split('\n').map((text, i) => {
      const rawEnd = lines[line + i].trimEnd().length - raw[i].trimEnd().length
      return offsets[line + i] + rawEnd + raw[i].indexOf(text)
    })
  }

  function* blocks(children, line, quoteText) {
    let at = 0
    for (const token of children) {
      // marked lexes a quote's lazy lines separately and drops the line end
      // before them from the tokens. It is still in the quote's text.
      if (quoteText && !quoteText.startsWith(token.raw, at)) {
        const dropped = /^[ \t]*\n/.exec(quoteText.slice(at))
        if (dropped) {
          at += dropped[0].length
          line++
        }
      }
      if (token.type === 'table') {
        yield* cells(token.header, line)
        for (const [i, row] of token.rows.entries()) yield* cells(row, line + 2 + i)
      } else if (token.type === 'list') {
        yield* blocks(token.items, line)
      } else if (token.type === 'reveal') {
        yield* blocks(token.tokens, line + 1)
      } else if (token.type === 'blockquote') {
        yield* blocks(token.tokens, line, token.text)
      } else if (token.type === 'list_item') {
        yield* blocks(token.tokens, line)
      } else if (token.tokens) {
        const found = [...highlights(token.tokens, 0)]
        if (found.length) yield* place(token, found, line)
      }
      line += countNewlines(token.raw)
      at += token.raw.length
    }
  }

  function* place(token, found, line) {
    const starts = textLines(token, line)
    let row = 0
    let rowStart = 0
    for (const { token: highlight, at } of found) {
      for (let next; (next = token.text.indexOf('\n', rowStart)) !== -1 && next < at; row++) rowStart = next + 1
      const start = starts[row] + at - rowStart
      yield checked(highlight, start, start + highlight.raw.length, false)
    }
  }

  /** A cell's text has `\|` unescaped, so map each character back. */
  function* cells(row, line) {
    let unescaped = ''
    const map = []
    for (const match of lines[line].matchAll(/\\\||[^]/g)) {
      // A bare pipe is a cell boundary. A newline cannot occur in cell text.
      unescaped += match[0] === '|' ? '\n' : match[0].at(-1)
      map.push(offsets[line] + match.index)
    }
    map.push(offsets[line] + lines[line].length)
    let from = 0
    for (const cell of row) {
      if (!cell.text) continue
      const cellStart = unescaped.indexOf(cell.text, from)
      from = cellStart + cell.text.length
      for (const { token, at } of highlights(cell.tokens, 0)) {
        yield checked(token, map[cellStart + at], map[cellStart + at + token.raw.length], true)
      }
    }
  }

  /** Editing the wrong bytes would corrupt a document, so never guess. */
  function checked(token, start, end, inTable) {
    const slice = source.slice(start, end)
    if ((inTable ? slice.replaceAll('\\|', '|') : slice) !== token.raw) {
      throw new Error(`Internal error: could not locate ${token.raw} in the source`)
    }
    return { token, start, end, inTable }
  }

  yield* blocks(tokens, 0)
}

/** Highlights in inline tokens, as offsets into the text those tokens came from. */
function* highlights(tokens, at) {
  for (const token of tokens) {
    if (token.type === 'highlight') {
      yield { token, at }
    } else if (token.tokens) {
      const inside = token.tokens.map((child) => child.raw).join('')
      yield* highlights(token.tokens, at + token.raw.indexOf(inside, token.type === 'image' ? 2 : 1))
    }
    at += token.raw.length
  }
}

const countNewlines = (text) => text.split('\n').length - 1
