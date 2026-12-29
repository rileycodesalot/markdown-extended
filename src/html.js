import { decodeHTML } from 'entities';

export function escapeHtml(text) {
  return text.replace(/[&<>"']/gu, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function inlineText(tokens) {
  return tokens.map(token => {
    if (token.type === 'br') return ' ';
    if (token.tokens && !token.autolink) return inlineText(token.tokens);
    if (token.type === 'text' && !token.escaped) return decodeHTML(token.text);
    return token.text ?? '';
  }).join('');
}

const allowedProtocols = new Set(['https:', 'http:', 'mailto:']);

function anchor({ href, title, autolink }, label) {
  const destination = autolink ? href : decodeHTML(href);
  if (/[\u0000-\u001f\u007f]/u.test(destination)) return label;
  try {
    if (!allowedProtocols.has(new URL(destination, 'https://mde.invalid/').protocol)) return label;
  } catch {
    return label;
  }
  const titleAttribute = title ? ` title="${escapeHtml(decodeHTML(title))}"` : '';
  return `<a href="${escapeHtml(destination)}"${titleAttribute}>${label}</a>`;
}

export const safeRenderer = {
  html({ text }) {
    return escapeHtml(text);
  },
  text(token) {
    // Marked otherwise passes text inside raw HTML through without escaping.
    return token.escaped ? escapeHtml(token.text) : false;
  },
  link(token) {
    if (token.autolink) return anchor(token, escapeHtml(token.text));
    this.insideLink = true;
    let label;
    try {
      label = this.parser.parseInline(token.tokens);
    } finally {
      this.insideLink = false;
    }
    return anchor(token, label);
  },
  image(token) {
    // Keep the offline page independent of image hosts and local files.
    const label = inlineText(token.tokens) || 'Image';
    return this.insideLink ? escapeHtml(label) : anchor(token, escapeHtml(label));
  },
};

export const renderHighlight = ({ text }) => `<mark>${escapeHtml(text)}</mark>`;

export function renderReveal({ title, tokens }) {
  return `<details>\n<summary>${escapeHtml(title)}</summary>\n${this.parser.parse(tokens)}</details>\n`;
}

export function renderPage(compiler, tokens) {
  let firstHeading;
  compiler.walkTokens(tokens, token => {
    if (!firstHeading && token.type === 'heading') firstHeading = token;
  });
  const title = (firstHeading && inlineText(firstHeading.tokens).trim()) || 'Markdown Extended';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${escapeHtml(title)}</title>
<style>
  :root {
    color-scheme: light dark;
    --page: light-dark(#faf9f6, #141619);
    --text: light-dark(#252925, #e5e9e4);
    --muted: light-dark(#54615a, #adbab2);
    --line: light-dark(#d3d9d3, #424d47);
    --panel: light-dark(#f0f2ee, #1d2421);
    --accent: light-dark(#155f49, #8ed9b9);
    --highlight: light-dark(#f8e19a, #68551c);
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    background: var(--page);
    color: var(--text);
    font: 1rem/1.65 system-ui, sans-serif;
  }
  article {
    max-width: 72ch;
    margin-inline: auto;
    padding: clamp(1rem, 5vw, 3rem);
    overflow-wrap: anywhere;
  }
  h1, h2, h3, h4, h5, h6 { line-height: 1.2; }
  h1 { font-size: clamp(1.8rem, 5vw, 2.75rem); }
  a { color: var(--accent); text-underline-offset: 0.18em; }
  :focus-visible { outline: 2px solid var(--accent); outline-offset: 4px; }
  mark { background: var(--highlight); color: var(--text); border-radius: 0.15em; }
  pre, details {
    margin-block: 1.25rem;
    border: 1px solid var(--line);
    border-radius: 0.6rem;
    padding: 0.8rem 1rem;
    background: var(--panel);
  }
  pre { overflow-x: auto; tab-size: 4; }
  code { font: 0.92em ui-monospace, monospace; }
  p code, li code { background: var(--panel); }
  summary { cursor: pointer; font-weight: 650; color: var(--accent); }
  details > :last-child { margin-bottom: 0; }
  blockquote { margin-inline: 0; padding-inline: 1rem; border-inline-start: 2px solid var(--line); color: var(--muted); }
  hr { border: 0; border-top: 1px solid var(--line); }
</style>
</head>
<body>
<main>
<article>
${compiler.parser(tokens)}</article>
</main>
</body>
</html>
`;
}
