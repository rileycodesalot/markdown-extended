# Markdown Extended specification v0.1.0

## Base Markdown

MDE uses the Marked lexer and renderer, with the exact dependency version in the npm lockfile and the options `gfm: false`, `pedantic: false`, and `breaks: false`. This is the baseline dialect, without GFM tables, task lists or bare URL autolinking. The specification makes no claim of full CommonMark conformance.

MDE files use UTF-8. The compiler normalizes CRLF and bare CR to LF in both exports. Line numbers still refer to the original lines. Other source bytes are preserved in Markdown except for recognised extension spans.

## MDE syntax

| Source | HTML | Portable Markdown |
| --- | --- | --- |
| Ordinary Markdown | Marked rendering under the HTML policy below | Original Markdown |
| `==zero==` | `<mark>zero</mark>` | `**zero**` |
| `:::reveal What gets printed?` … `:::` | Closed `details` with a `summary` and rendered body | `**What gets printed?**`, a blank line, and the visible body |

### Highlights

Use exact pairs of equals signs around non-empty, single-line plain text. The first and last characters inside the pair must be non-whitespace. Longer runs, empty markers and unmatched markers remain ordinary Markdown. Multiple highlights can appear on the same line. A Markdown backslash escape on the opening equals sign suppresses the extension. Highlight content is literal text, so markup inside it is never compiled recursively.

Markers inside inline code, fenced code, indented code, link destinations and image URLs are literal. Markers in link labels can highlight text. A pair does not match across the boundary into a code span, link, autolink or HTML tag. Markdown block syntax takes precedence, including Setext heading underlines.

### Reveals

At a top-level block boundary in column one, write `:::reveal`, a space and a title. The title is trimmed and read as plain text. End the body with a line containing exactly `:::` in column one. The body uses the same Markdown dialect and can contain paragraphs, lists, code and highlights. A shorter or different fence delimiter does not end a backtick or tilde fence, and `:::` inside that fence never closes the reveal.

A reveal cannot interrupt a paragraph or begin inside a list, blockquote or code block. A column-one reveal opener inside a reveal body is an error outside fenced code. Unknown directives and standalone closers have ordinary Markdown meaning.

An invalid document produces no output. Diagnostics point to the opener for empty and unclosed reveals and to the inner opener for nesting. Locations are one-based.

| Code | Diagnostic |
| --- | --- |
| `MDE001` | Empty reveal title. Add a title after :::reveal. |
| `MDE002` | Unclosed reveal. Add a line containing ::: after the answer. |
| `MDE003` | Nested reveal. Close the first reveal before opening another. |

## Rendering policy

HTML is an English-language UTF-8 document with inline styles, viewport metadata, a semantic article and a plain-text title from the first heading. If that heading is absent or empty, the title is “Markdown Extended.” The Marked token renderer emits fixed structural HTML. Source HTML is escaped, extension text and link attributes are encoded for their contexts, and links allow relative destinations and the HTTP, HTTPS and mailto schemes. Control characters and other schemes are rejected. Unsafe links are shown as text. Markdown images appear as linked alt text with no automatic image requests. The page uses native disclosure elements and includes a content security policy that blocks resource loads and scripts.

Markdown uses escaped bold text for highlights and reveal summaries. When punctuation beside a word prevents Markdown's bold delimiters from working, a highlight uses an inline `strong` tag with encoded text. The export removes the closer and inserts a separator if needed to keep the following block distinct. Code, destinations, author HTML and other unaffected text remain as supplied apart from line endings. Markdown hosts apply their own content policy.

Compilation performs no network or filesystem access and does not execute document text.
