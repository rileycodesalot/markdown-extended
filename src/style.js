/** Page styles. System fonts only: the page must not request anything. */
export const css = `:root {
  color-scheme: light dark;
  --text: light-dark(#1f2328, #e2e5e9);
  --muted: light-dark(#59626d, #a0a9b4);
  --page: light-dark(#ffffff, #16181c);
  --panel: light-dark(#f5f6f8, #1f2227);
  --line: light-dark(#d5d9df, #3a3f47);
  --link: light-dark(#0b57a4, #8ab8f0);
  --mark: light-dark(#fff0a8, #5c4b00);
}
* { box-sizing: border-box; }
body {
  margin: 0;
  background: var(--page);
  color: var(--text);
  font: 1.0625rem/1.65 system-ui, sans-serif;
  overflow-wrap: break-word;
}
main { max-width: 43rem; margin: 0 auto; padding: 3rem 1.25rem 5rem; }
h1, h2, h3, h4, h5, h6 { margin: 2em 0 0.6em; line-height: 1.25; text-wrap: balance; }
h1 { font-size: 1.9rem; margin-top: 0; }
h2 { font-size: 1.4rem; }
h3 { font-size: 1.15rem; }
h4, h5, h6 { font-size: 1rem; }
p, ul, ol, pre, table, blockquote, details { margin: 0 0 1.15rem; }
a { color: var(--link); text-underline-offset: 0.15em; }
:focus-visible { outline: 2px solid var(--link); outline-offset: 2px; }
mark { background: var(--mark); color: inherit; padding: 0.05em 0.2em; border-radius: 2px; }
code { font: 0.9em/1.55 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
:not(pre) > code { background: var(--panel); padding: 0.1em 0.3em; border-radius: 3px; }
pre { overflow-x: auto; padding: 0.9rem 1rem; background: var(--panel); border: 1px solid var(--line); border-radius: 4px; }
table { display: block; max-width: 100%; overflow-x: auto; border-collapse: collapse; }
th, td { padding: 0.4rem 0.75rem; border: 1px solid var(--line); overflow-wrap: normal; }
blockquote { margin-inline: 0; padding-left: 1rem; border-left: 3px solid var(--line); color: var(--muted); }
img { max-width: 100%; height: auto; }
hr { margin: 2.5rem 0; border: 0; border-top: 1px solid var(--line); }
details { border-block: 1px solid var(--line); }
summary { padding: 0.75rem 0; font-weight: 600; cursor: pointer; }
details[open] > summary { margin-bottom: 0.5rem; }
`
