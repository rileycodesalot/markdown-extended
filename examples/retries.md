# Why does zero become three?

Your user set retries to **zero**. Predict the output before you run this.

```js
const settings = { retries: 0 }
console.log(settings.retries || 3)
```

**What gets printed?**

It prints **3**. The logical OR operator uses its fallback when the left side is falsy. Zero is falsy.

Use `??` to keep zero and fall back only for `null` or `undefined`.

```js
console.log(settings.retries ?? 3) // 0
```
