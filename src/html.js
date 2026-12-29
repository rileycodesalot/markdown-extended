import { Parser, Renderer } from 'marked'
import sanitizeHtml from 'sanitize-html'
import { baseline } from './parser.js'
import { css } from './style.js'

const escapes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const escapeHtml = (text) => text.replace(/[&<>"']/g, (char) => escapes[char])

/** Everything marked and MDE can produce. Anything else is dropped. */
const policy = {
  allowedTags: [
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'blockquote', 'ul', 'ol', 'li', 'input', 'hr', 'br', 'pre', 'code',
    'table', 'thead', 'tbody', 'tr', 'th', 'td', 'a', 'img', 'em', 'strong', 'del', 'mark', 'details', 'summary',
  ],
  allowedAttributes: {
    a: ['href', 'title'],
    img: ['src', 'alt', 'title'],
    ol: ['start'],
    th: ['align'],
    td: ['align'],
    input: [{ name: 'type', values: ['checkbox'] }, 'checked', 'disabled'],
  },
  allowedClasses: { code: ['language-*'] },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowedSchemesByTag: { img: ['http', 'https'] },
  allowProtocolRelative: false,
}

class SafeRenderer extends Renderer {
  insideAlt = false

  /** Raw HTML in the source is shown, not run. */
  html({ text }) {
    return escapeHtml(text)
  }

  /** marked trusts text that follows an inline <pre> or <code> tag. We escaped that tag. */
  text(token) {
    return super.text({ ...token, escaped: false })
  }

  /** Alt text is an attribute, so a highlight in it contributes only its words. */
  image(token) {
    this.insideAlt = true
    try {
      return super.image(token)
    } finally {
      this.insideAlt = false
    }
  }
}

const extensions = {
  childTokens: {},
  renderers: {
    highlight({ text }) {
      return this.parser.renderer.insideAlt ? escapeHtml(text) : `<mark>${escapeHtml(text)}</mark>`
    },
    reveal({ title, tokens }) {
      return `<details>\n<summary>${escapeHtml(title)}</summary>\n${this.parser.parse(tokens)}</details>\n`
    },
  },
}

export function renderHtml({ tokens }) {
  const parser = new Parser({ ...baseline, extensions, renderer: new SafeRenderer() })
  // User content is sanitised first and only then placed in the trusted shell.
  const body = sanitizeHtml(parser.parse(tokens), policy)
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${pageTitle(tokens, parser)}</title>
<style>
${css}</style>
</head>
<body>
<main>
<article>
${body}</article>
</main>
</body>
</html>
`
}

/** Escaped text of the first top-level heading. A heading in a reveal would spoil the answer. */
function pageTitle(tokens, parser) {
  const heading = tokens.find((token) => token.type === 'heading')
  if (!heading) return 'Untitled document'
  // Removing every tag from the rendered heading leaves escaped text.
  const text = sanitizeHtml(parser.parseInline(heading.tokens), { allowedTags: [] })
  return text.replace(/\s+/g, ' ').trim() || 'Untitled document'
}
