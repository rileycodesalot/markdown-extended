# Markdown Extended (MDE)

An extended Markdown language for expressive, interactive and portable documents.

Write one readable `.mde` file. MDE compiles it to an interactive offline HTML page and to portable Markdown, and tells CI when the published Markdown is stale. Readers do not need to install anything.

````md
Your user set retries to ==zero==. Predict the output before you run this.

:::reveal What gets printed?
It prints **3**. Zero is falsy.
:::
````

| You write | HTML page | Portable Markdown |
| --- | --- | --- |
| `==zero==` | Highlighted text | `**zero**` |
| `:::reveal` | A closed question the reader can open | The question in bold, then the visible answer |

The full example is [`examples/retries.mde`](examples/retries.mde), and [`examples/retries.md`](examples/retries.md) is its Markdown export.

## Try it

You need Node.js 22.12 or later, npm and a clone of this repository. MDE is not published to npm.

```sh
npm ci
npm test
node ./bin/mde.js build examples/retries.mde --format html -o demo.html
```

Open `demo.html` in a browser. It works offline.

## Commands

```sh
# Print the export, or write it to a new file
node ./bin/mde.js build guide.mde --format md
node ./bin/mde.js build guide.mde --format md -o guide.md

# Update an existing export
node ./bin/mde.js build guide.mde --format md -o guide.md --replace

# Validate the source
node ./bin/mde.js check guide.mde

# Fail if the published export is stale
node ./bin/mde.js check guide.mde --format md --against guide.md
```

| Exit code | Meaning |
| --- | --- |
| `0` | Success |
| `1` | Invalid document, or a missing or stale export |
| `2` | Incorrect usage, or a file error |

Run the last command in CI. When someone edits the source and forgets the export, it fails with:

```text
guide.md is stale: it does not match a fresh build of guide.mde. Update it with:
  node bin/mde.js build guide.mde --format md -o guide.md --replace
```

The comparison is byte for byte and exports use LF line endings. If contributors use Windows, add `*.md text eol=lf` to `.gitattributes`.

`build` never overwrites a file without `--replace`, never writes through a symbolic link and never writes to its own source.

## Fix an error

Problems are reported as `file:line:column CODE message`:

```text
examples/retries.mde:10:1 MDE002 Unclosed reveal. Add a line containing ::: after the answer.
```

Go to that line and apply the fix in the message. For an unclosed reveal, the position is the line that opened it. The closing `:::` must be alone on its line, with no spaces before or after it.

If `:::reveal` appears in the output as text, check that it starts in column one and has a blank line before it.

## Use it as a library

```js
import { compile } from 'markdown-extended'

const { output, diagnostics } = compile('Set it to ==zero==.', { format: 'md' })
// output: 'Set it to **zero**.'
// diagnostics: []
```

`format` is `"html"` or `"md"`. For an invalid document, `output` is `null` and each diagnostic has a `code`, `message`, `line` and `column`. `compile` does not touch the filesystem, the network or the console.

## How a reveal travels through the compiler

1. **Text to tokens** ([`src/parser.js`](src/parser.js)). The `marked` parser splits a document into blocks such as headings, lists and code. At each block, `revealTokenizer` gets the first look. If the text starts with `:::reveal`, it finds the closing `:::` and asks `marked` to tokenize the body. If the body ends in an unfinished code fence, that `:::` was code, so it keeps looking.
2. **Tokens to diagnostics.** Mistakes are collected as data with a position. If there are any, `compile` stops here and returns no output.
3. **Tokens to HTML** ([`src/html.js`](src/html.js)). The reveal token becomes `<details>` and `<summary>`. The result is sanitised and placed in the page.
4. **The same tokens to Markdown** ([`src/markdown.js`](src/markdown.js)). The exporter does not rebuild the document. It copies your source and replaces only the spans that the reveal and highlight tokens cover, so everything else survives exactly.

[`src/cli.js`](src/cli.js) handles files and exit codes around that core.

### Add a syntax test

Highlight cases are rows in the `cases` table in [`test/highlight.test.js`](test/highlight.test.js): a name, the source, the expected HTML and the expected Markdown. Reveal tests are in [`test/reveal.test.js`](test/reveal.test.js). Write the test, watch it fail, then change the parser. The rules are in [`spec/SPEC.md`](spec/SPEC.md).

A test also compiles thousands of generated documents. To run more of them:

```sh
MDE_FUZZ_SEED=42 MDE_FUZZ_ROUNDS=100000 npm test
```

## Not supported

- Nested reveals, or reveals inside lists and block quotes
- Markdown inside a highlight or a reveal title
- HTML in the source: the page shows it as text
- Embedded images: the page links to them, so it needs them to be reachable
- Page languages other than `lang="en"`
- In the Markdown export, a list that ends a reveal joins a list that directly follows it
- Running code examples, themes and plugins

## Licence

[MIT](LICENSE)
