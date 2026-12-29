# Markdown Extended (MDE) 0.1

An `.mde` file is Markdown plus two constructs: highlights and reveals. This document has three parts: the Markdown it starts from, the syntax it adds, and how each output is rendered. The tests in `test/` cover the rules below.

## 1. Base dialect

The base is GitHub Flavored Markdown as implemented by [`marked`](https://marked.js.org) **18.4.5**, with these options:

| Option | Value |
| --- | --- |
| `gfm` | `true` |
| `breaks` | `false` |
| `pedantic` | `false` |

The version is pinned exactly. No CommonMark or GFM conformance suite has been run against this project, so it makes no claim of full compliance.

Before parsing, a leading byte order mark is removed, and CRLF and lone CR line endings become LF. Neither changes a line or column number.

## 2. MDE syntax

### 2.1 Highlight

`==text==`

- The delimiters are runs of exactly two equals signs. Longer runs are literal.
- The content is non-empty, stays on one line, and has no whitespace directly inside the delimiters. It may contain single equals signs.
- The content is plain text. Markdown, entities and highlights inside it are not parsed.
- A backslash before the opener suppresses the highlight: `\==text==`.
- Highlights work wherever the base dialect parses inline text, including headings, lists, table cells, link text and image alt text.
- Code, link destinations, image URLs and raw HTML are literal.
- Anything that does not match is ordinary text.

### 2.2 Reveal

```text
:::reveal What gets printed?
The answer, in Markdown.
:::
```

- **Opener:** `:::reveal`, a space and a title, starting in column one at a top-level block boundary. The title is plain text and is trimmed.
- **Block boundary:** a line that would continue an open block is not a boundary. Directly after a paragraph line, `:::reveal` is therefore ordinary text. Leave a blank line before it.
- **Closer:** a line that is exactly `:::`, starting in column one, with no trailing spaces. The first one after the opener that is not inside a top-level backtick or tilde fence closes the reveal, along with any other block still open in the body.
- **Body:** any Markdown, including paragraphs, lists, code fences and highlights. It may be empty.
- Reveals do not nest, and are not recognised inside lists or block quotes.
- Unknown directives such as `:::note`, and an isolated `:::`, are ordinary Markdown.

### 2.3 Diagnostics

An invalid document has diagnostics and no output. Lines and columns are one-based positions in the original file.

| Code | Position | Message |
| --- | --- | --- |
| `MDE001` | opener | Empty reveal title. Add a question after :::reveal. |
| `MDE002` | opener | Unclosed reveal. Add a line containing ::: after the answer. |
| `MDE003` | inner opener | Nested reveal. Close the outer reveal with ::: before this line, or move this one outside it. |

Checking stops at an unclosed reveal, because the meaning of everything after it is uncertain.

## 3. Rendering

| Source | HTML | Portable Markdown |
| --- | --- | --- |
| Ordinary Markdown | Base rendering, then the safety policy | Unchanged |
| `==zero==` | `<mark>zero</mark>` | `**zero**` |
| Reveal | Closed `<details>` with a `<summary>` and the rendered body | `**Title**`, one blank line, then the body |

Output depends only on the source text. It contains no timestamps, paths or version numbers.

### 3.1 HTML

The result is a complete page with inline CSS, no JavaScript and `lang="en"`. Its title is the text of the first top-level heading outside a reveal, or `Untitled document`.

Input is untrusted:

- HTML in the source is escaped and shown as text.
- Rendered content passes through `sanitize-html` with an explicit list of tags and attributes, and only then goes into the page shell.
- Links may be `http`, `https`, `mailto` or relative. Images may be `http`, `https` or relative. Other schemes and protocol-relative URLs are removed.

The compiler never runs code from a document, reads a path named in one or fetches a link. Images are not embedded, so a page that references images loads them when it is opened.

### 3.2 Portable Markdown

The exporter copies the source and replaces only recognised highlights and reveals. Apart from the line ending and byte order mark changes in section 1, every other byte is preserved, including code.

- Titles and highlighted text are backslash-escaped where Markdown would otherwise interpret them. In a table, `|` stays escaped.
- Blank lines at the start of a reveal's body become exactly one. If text directly follows the closer, one blank line is inserted.
- Bold cannot start or end between a word and punctuation, so there the punctuation moves outside: `x==(a)==y` becomes `x(**a**)y`.
- Raw HTML from the author is preserved. Whoever displays the Markdown is responsible for its own HTML policy.
