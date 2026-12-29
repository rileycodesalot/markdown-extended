import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseDocument, DomUtils } from 'htmlparser2'
import { compile } from '../src/index.js'

export const fixture = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

export function valid(source, format) {
  const { output, diagnostics } = compile(source, { format })
  assert.deepEqual(diagnostics, [])
  return output
}
export const md = (source) => valid(source, 'md')
export const page = (source) => parseDocument(valid(source, 'html'))
export const all = (node, name) => DomUtils.getElementsByTagName(name, node, true)
export const text = (node) => DomUtils.textContent(node)
/** The rendered document body, without the trusted page shell. */
export const article = (source) => all(page(source), 'article')[0]
export const inner = (source) => DomUtils.getInnerHTML(article(source), { encodeEntities: 'utf8' }).trim()
/** Re-serialise HTML so two renderings can be compared as DOM trees. */
export const canonical = (html) => DomUtils.getOuterHTML(parseDocument(html), { encodeEntities: 'utf8' }).trim()
/** Assert invalid and return `CODE line:column` strings. */
export function problems(source) {
  const results = ['html', 'md'].map((format) => compile(source, { format }))
  assert.deepEqual(results[0], results[1])
  assert.equal(results[0].output, null)
  return results[0].diagnostics.map((d) => `${d.code} ${d.line}:${d.column}`)
}
