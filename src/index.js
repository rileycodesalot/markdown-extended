import { highlight, markdown, reveal } from './parser.js';
import { renderHighlight, renderPage, renderReveal, safeRenderer } from './html.js';
import { renderMarkdown } from './portable.js';

export function compile(source, { format } = {}) {
  if (format !== 'html' && format !== 'md') throw new TypeError('Expected format "html" or "md".');
  const document = source.replace(/\r\n?/gu, '\n');
  const diagnostics = [];
  const compiler = markdown([
    { ...highlight, renderer: renderHighlight },
    { ...reveal(document, diagnostics), renderer: renderReveal },
  ]);
  compiler.use({ renderer: safeRenderer });
  const tokens = compiler.lexer(document);
  if (diagnostics.length) return { output: null, diagnostics };

  const output = format === 'html' ? renderPage(compiler, tokens) : renderMarkdown(document, tokens);
  return { output, diagnostics };
}
