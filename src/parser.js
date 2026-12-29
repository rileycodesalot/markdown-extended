import { Marked } from 'marked';

export const baseline = { gfm: false, pedantic: false, breaks: false };

const highlightPattern = /^==(?!=)((?:[^=\n]|=(?!=))+)==(?!=)/u;

function crossesInlineSyntax(source, closing, rules) {
  // An opening == must not consume a closing == that belongs to an opaque
  // Markdown span. Complete constructs inside a highlight are just plain text.
  const markers = /\\[!-/:-@\[-`{-~]|`+|\[|</gu;
  markers.lastIndex = 2;
  for (let marker; (marker = markers.exec(source)) && marker.index < closing;) {
    const tail = source.slice(marker.index);
    let span;
    switch (marker[0][0]) {
      case '`': span = rules.code.exec(tail); break;
      case '[': span = rules.link.exec(tail) ?? rules.reflink.exec(tail); break;
      case '<': span = rules.autolink.exec(tail) ?? rules.tag.exec(tail); break;
    }
    if (span) {
      const end = marker.index + span[0].length;
      if (end > closing) return true;
      markers.lastIndex = end;
    }
  }
  return false;
}

export function markdown(extensions = []) {
  return new Marked(baseline, { extensions });
}

export const highlight = {
  name: 'highlight',
  level: 'inline',
  start(source) {
    return source.indexOf('==');
  },
  tokenizer(source, tokens) {
    if (!source.startsWith('==') || tokens.at(-1)?.raw.endsWith('=') || this.lexer.state.inRawBlock) return;
    const match = highlightPattern.exec(source);
    if (!match || /^\s|\s$/u.test(match[1])) return;
    if (crossesInlineSyntax(source, match[0].length - 2, this.lexer.tokenizer.rules.inline)) return;
    return { type: 'highlight', raw: match[0], text: match[1] };
  },
};

const revealOpener = /^:::reveal(?: +([^\n]*))?(?=\n|$)/u;
const fenceOpener = /^ {0,3}(`{3,}(?!`)[^`\n]*|~{3,}[^\n]*)$/u;

function revealEnd(source, start) {
  let fence;
  for (let position = start; position < source.length;) {
    const newline = source.indexOf('\n', position);
    const end = newline === -1 ? source.length : newline;
    const line = source.slice(position, end);
    const next = newline === -1 ? end : end + 1;

    if (fence) {
      const candidate = /^ {0,3}(`+|~+)[ \t]*$/u.exec(line)?.[1];
      if (candidate?.[0] === fence[0] && candidate.length >= fence.length) fence = undefined;
    } else {
      if (line === ':::') return { position, next };
      if (revealOpener.test(line)) return { position, nested: true };
      const marker = fenceOpener.exec(line)?.[1];
      if (marker) fence = /^(`+|~+)/u.exec(marker)[0];
    }
    position = next;
  }
  return null;
}

export function reveal(document, diagnostics) {
  function error(code, message, offset, raw) {
    const line = document.slice(0, offset).split('\n').length;
    diagnostics.push({ code, message, line, column: 1 });
    return { type: 'reveal', raw, tokens: [] };
  }

  return {
    name: 'reveal',
    level: 'block',
    tokenizer(source, tokens) {
      // Marked also calls block extensions inside quotes and list items.
      if (tokens !== this.lexer.tokens) return;
      const offset = document.length - source.length;
      if (offset > 0 && document[offset - 1] !== '\n') return;
      const opener = revealOpener.exec(source);
      if (!opener) return;

      const title = opener[1]?.trim();
      if (!title) {
        return error('MDE001', 'Empty reveal title. Add a title after :::reveal.', offset, source);
      }

      const bodyStart = opener[0].length + 1;
      const closer = revealEnd(source, bodyStart);
      if (!closer) {
        return error('MDE002', 'Unclosed reveal. Add a line containing ::: after the answer.', offset, source);
      }
      if (closer.nested) {
        return error('MDE003', 'Nested reveal. Close the first reveal before opening another.', offset + closer.position, source);
      }

      const body = source.slice(bodyStart, closer.position);
      return {
        type: 'reveal',
        raw: source.slice(0, closer.next),
        offset,
        title,
        body,
        bodyStart,
        bodyEnd: closer.position,
        tokens: this.lexer.blockTokens(body),
      };
    },
  };
}
