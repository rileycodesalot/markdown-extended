import { parse } from './parser.js'
import { renderHtml } from './html.js'
import { renderMarkdown } from './markdown.js'

const renderers = { html: renderHtml, md: renderMarkdown }

/**
 * Compile MDE source. Pure: no filesystem, logging or process access.
 *
 * @param {string} source
 * @param {{ format: 'html' | 'md' }} options
 * @returns {{ output: string | null, diagnostics: { code: string, message: string, line: number, column: number }[] }}
 */
export function compile(source, { format } = {}) {
  if (typeof source !== 'string') throw new TypeError('source must be a string')
  if (!Object.hasOwn(renderers, format)) throw new TypeError('format must be "html" or "md"')
  const document = parse(source)
  const { diagnostics } = document
  return { output: diagnostics.length ? null : renderers[format](document), diagnostics }
}
