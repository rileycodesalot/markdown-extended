// Marked removes container prefixes and indentation before lexing their contents.
// A view maps the resulting token text back onto the original document.
function slice(view, start, end) {
  return {
    text: view.text.slice(start, end),
    offset: index => view.offset(start + index),
  };
}

function project(raw, text) {
  if (raw.text === text) return raw;

  const sourceLines = raw.text.split('\n');
  const tokenLines = text.split('\n');
  const segments = [];
  let tokenStart = 0;
  let sourceStart = 0;
  for (const [index, line] of tokenLines.entries()) {
    const original = sourceLines[index] ?? '';
    // Tabs can become spaces when a container marker changes the tab stop.
    const content = line.trimStart();
    const column = original.lastIndexOf(content);
    if (column >= 0) {
      segments.push({ tokenStart: tokenStart + line.length - content.length, sourceStart: sourceStart + column });
    } else {
      segments.push({ tokenStart, sourceStart: -1 });
    }
    tokenStart += line.length + 1;
    sourceStart += original.length + 1;
  }
  return {
    text,
    offset(index) {
      // An offset is requested only for a highlight character, never indentation.
      let low = 0;
      let high = segments.length;
      while (low < high) {
        const middle = (low + high) >>> 1;
        if (segments[middle].tokenStart <= index) low = middle + 1;
        else high = middle;
      }
      const segment = segments[low - 1];
      return !segment || segment.sourceStart < 0
        ? -1
        : raw.offset(segment.sourceStart + index - segment.tokenStart);
    },
  };
}

function literal(text) {
  return text.replace(/[\\`*_\[\]<>&~|]/gu, '\\$&').replace(/={2,}/gu, run => run.replace(/=/gu, '\\='));
}

const startsWithPunctuation = /^[\p{P}\p{S}]/u;
const endsWithPunctuation = /[\p{P}\p{S}]$/u;
const startsWithWord = /^[^\s\p{P}\p{S}]/u;
const endsWithWord = /[^\s\p{P}\p{S}]$/u;

function boldHighlight(text, source, start, end) {
  const escaped = literal(text);
  const before = source.slice(Math.max(0, start - 2), start);
  const after = source.slice(end, end + 2);
  if ((endsWithWord.test(before) && startsWithPunctuation.test(escaped))
      || (startsWithWord.test(after) && endsWithPunctuation.test(escaped))) {
    // Markdown emphasis cannot flank punctuation here. Character references
    // preserve the plain text inside an inline strong tag.
    const encoded = text.replace(/[!-/:-@\[-`{-~]/gu, character => `&#${character.charCodeAt(0)};`);
    return `<strong>${encoded}</strong>`;
  }
  return `**${escaped}**`;
}

function locateBlock(view, cursor, raw) {
  if (view.text.startsWith(raw, cursor)) return [slice(view, cursor, cursor + raw.length), cursor + raw.length];

  // In nested blocks Marked can append a blank or indented continuation to
  // token.raw with different whitespace from the container's visible text.
  // Align that token in order, keeping all non-whitespace characters anchored.
  const positions = [];
  for (let index = 0; index < raw.length; index++) {
    const character = raw[index];
    if (/\s/u.test(character)) {
      positions.push(cursor);
      if (character === view.text[cursor]) cursor++;
    } else {
      while (cursor < view.text.length && /\s/u.test(view.text[cursor])) cursor++;
      if (character !== view.text[cursor]) {
        throw new Error(`Could not locate block Markdown in its source at token offset ${index}.`);
      }
      positions.push(cursor++);
    }
  }
  return [{ text: raw, offset: index => view.offset(positions[index]) }, cursor];
}

function collectInline(view, tokens, edits, source) {
  let cursor = 0;
  for (const token of tokens) {
    const start = view.text.indexOf(token.raw, cursor);
    if (start < 0) throw new Error('Could not locate inline Markdown in its source.');
    cursor = start + token.raw.length;
    if (token.type === 'highlight') {
      const offset = view.offset(start);
      const end = offset + token.raw.length;
      if (offset < 0 || source.slice(offset, end) !== token.raw) {
        throw new Error('Could not locate highlight in its source.');
      }
      edits.push({ start: offset, end, text: boldHighlight(token.text, source, offset, end) });
    } else if (token.tokens && !token.autolink) {
      const prefix = { link: 1, image: 2, em: 1, strong: 2 }[token.type] ?? 0;
      collectInline(slice(view, start + prefix, cursor), token.tokens, edits, source);
    }
  }
}

function collectBlocks(view, tokens, edits, source) {
  let cursor = 0;
  for (const token of tokens) {
    const [raw, next] = locateBlock(view, cursor, token.raw);
    cursor = next;
    switch (token.type) {
      case 'reveal': {
        const { offset, bodyStart, bodyEnd, body, title } = token;
        edits.push({ start: offset, end: offset + bodyStart, text: `**${literal(title)}**\n\n` });
        collectBlocks(slice(raw, bodyStart, bodyEnd), token.tokens, edits, source);
        const end = offset + token.raw.length;
        const separator = end < source.length && source[end] !== '\n' && !body.endsWith('\n\n') && body
          ? '\n'
          : '';
        edits.push({ start: offset + bodyEnd, end, text: separator });
        break;
      }
      case 'list':
        collectBlocks(raw, token.items, edits, source);
        break;
      case 'list_item':
        collectBlocks(project(raw, token.text), token.tokens, edits, source);
        break;
      case 'blockquote': {
        // Strip a single marker per line. Marked's blockquote.text can contain
        // replayed text when it continues a nested quote or a lazy paragraph.
        const body = raw.text.replace(/^ {0,3}>[ \t]?/gmu, '');
        collectBlocks(project(raw, body), token.tokens, edits, source);
        break;
      }
      case 'paragraph':
      case 'heading':
      case 'text':
        collectInline(project(raw, token.text), token.tokens, edits, source);
        break;
    }
  }
}

export function renderMarkdown(source, tokens) {
  const edits = [];
  collectBlocks({ text: source, offset: index => index }, tokens, edits, source);
  const result = [];
  let cursor = 0;
  for (const { start, end, text } of edits) {
    if (start < cursor) throw new Error('Overlapping Markdown source edits.');
    result.push(source.slice(cursor, start), text);
    cursor = end;
  }
  return result.join('') + source.slice(cursor);
}
