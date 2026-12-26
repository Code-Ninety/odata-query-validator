# Contributing

A wrong answer is the most useful report: open an issue with the smallest input that shows it.

To change the code you need Node 22.18 or newer and Google Chrome (for the page test).

```sh
npm ci --ignore-scripts
npm run check      # lint, types, tests with coverage, build, size, package, page
npm run mutation   # changes the core on purpose: a test has to fail each time
```

- `grammar/` holds the official files, byte for byte. `npm run grammar` makes `src/core/grammar-text.ts` from them.
- `test/official/cases.json` holds a part of the official test cases. They and the grammar stand under the terms of OASIS: `LICENSE-OASIS.txt`.
- A new mistake to be found is a new row in `test/tables/`.
- Write the test first and see it fail.
- `src/core/` uses neither Node nor the browser, and has no dependencies.
- Pull requests are small and do one thing. CI has to pass.
