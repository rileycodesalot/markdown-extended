# Markdown Extended (MDE)

Write a troubleshooting guide once in a readable `.mde` file. Build an offline HTML page where readers can try the example before revealing the answer, and a GitHub-friendly Markdown file where the same answer is always visible.

````markdown
# Why does zero become three?

Your user set retries to ==zero==. Predict the output before you run this.

```js
const settings = { retries: 0 }
console.log(settings.retries || 3)
```

:::reveal What gets printed?
It prints **3**. The logical OR operator uses its fallback when the left side is falsy. Zero is falsy.

Use `??` to keep zero and fall back only for `null` or `undefined`.

```js
console.log(settings.retries ?? 3) // 0
```
:::
````

The HTML highlights “zero” and puts the answer under the keyboard-accessible **What gets printed?** disclosure. The Markdown uses bold for the highlight and summary and shows the answer below it. [Source](examples/retries.mde) · [Markdown export](examples/retries.md)

## Try it locally

Use Node.js 22 or newer and npm. From the checkout, install the locked dependencies and write the demo to a fresh directory.

```sh
npm ci
demo_dir="$(mktemp -d)"
node ./bin/mde.js build examples/retries.mde --format html -o "$demo_dir/demo.html"
node ./bin/mde.js build examples/retries.mde --format md -o "$demo_dir/demo.md"
node ./bin/mde.js check examples/retries.mde
node ./bin/mde.js check examples/retries.mde --format md --against "$demo_dir/demo.md"
printf '%s\n' "$demo_dir/demo.html"
npm test
```

Open the printed HTML path in a browser. Once built, both exports work without MDE. With no `-o`, `build` writes only the document to stdout. Use `--help` for usage. Builds create new files by default. Use `--replace` with `-o` to intentionally regenerate an existing export.

Keep the `.mde` file as the source of truth. CI runs this comparison to catch drift after edits.

```sh
node ./bin/mde.js check examples/retries.mde --format md --against examples/retries.md
```

A diagnostic such as the following points to the opening directive. Add a line containing `:::` in column one after the answer, then run the check again.

```text
examples/retries.mde:10:1 MDE002 Unclosed reveal. Add a line containing ::: after the answer.
```

Exit codes are `0` for success, `1` for invalid documents or missing/stale exports, and `2` for incorrect usage or other file errors.

## Use the library

Inside the checkout, import the library from `./src/index.js`. When installed as a package, the import is `markdown-extended` and the executable is `mde`.

```js
import { compile } from './src/index.js';

const { output, diagnostics } = compile('# Retries\n\nKeep ==zero==.\n', {
  format: 'html',
});
```

`compile` takes a source string and returns a document or diagnostics. It leaves reading and writing files to the caller. Use `format: 'md'` for Markdown. Each diagnostic has a code, message, and one-based line and column. Invalid documents return `output: null`.

## How a reveal is compiled

Marked recognises Markdown blocks and inline spans. The MDE block extension sees a reveal opener at a top-level block boundary, records its source range, and passes the body back to the same lexer. That lexer can recognise highlights in the answer while leaving fenced code alone.

The HTML renderer turns the reveal token into `details` and `summary`. The Markdown renderer uses the token's source range to replace the opener with a bold title and remove the closer. It copies the surrounding Markdown and code from the source. For a new syntax test, add a case to [test/compiler.test.js](test/compiler.test.js) and assert both exports.

Nested reveals and executable code blocks are unsupported. HTML displays author-supplied tags as text and represents Markdown images as links to avoid automatic resource loads. The Markdown export preserves author content, so its host determines how raw HTML and URLs are handled. [Language specification](spec/SPEC.md)
