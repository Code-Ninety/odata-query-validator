# Contributing

A wrong answer is the most useful report: open an issue with the smallest input that shows it.

To change the code you need Node 22.18 or newer and Google Chrome (for the page test).

```sh
npm ci --ignore-scripts
npm run check      # lint, types, tests with coverage, build, size, package, page
npm run mutation   # changes operators in the core on purpose: a test should fail each time (an hour or more;
                   # for one file: npx stryker run --mutate src/core/even.ts)
npm run official   # fetches the official test cases again and runs them
```

- `grammar/` holds the official files, byte for byte. `npm run grammar` makes `src/core/grammar-text.ts` from them.
- `test/official/cases.json` holds the official test cases. They and the grammar stand under the terms of OASIS: `LICENSE-OASIS.txt`.
- A new mistake to be found is a new row in `test/tables/`.
- Write the test first and see it fail.
- `src/core/` uses neither Node nor the browser, and has no dependencies.
- Pull requests are small and do one thing. CI has to pass.
