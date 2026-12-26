# Modules, in building order

Each one: read its part of SPEC.md and its test files, write the code, run its test, commit. The types and signatures in `src/core/` are fixed; a body that throws `Not written yet.` is yours. Sizes are lines of code, a guide and not a limit. Small helpers go into files of their own beside the module.

Run one test file: `npx vitest run test/<name>.test.ts`. After each module also `npm run types && npm run lint`.

| # | Files | Interface | Test | Size |
|---|---|---|---|---|
| 1 | `abnf.ts`, `match.ts`, `matchRule` in `check.ts` | `compileGrammar(texts)`, `match(grammar, rule, text, { names, maxSteps })` | `abnf`, `official` | 300 |
| 2 | `pieces.ts`, `check.ts` | `splitQuery(query, { as, strict })`, `check(query, options)` with the codes `syntax`, `unfinished`, `extra-space`, `line-break`, `too-deep`, `too-complex` | `pieces` | 300 |
| 3 | `mistakes.ts` | `explain(piece, query)` | `mistakes` | 450 |
| 4 | `outline.ts` | `outline(piece)`; the `lower-case` warning for operators and functions | `outline` | 350 |
| 5 | `metadata.ts`, `names.ts` | `readMetadata(xml)`, `checkNames(path, options, metadata, from)` | `metadata`, `names` | 450 |
| 6 | `services.ts` | `checkService(service, query, options)` | `services`, `properties` | 300 |
| 7 | `command.ts`, `bin.ts`, `mcp/tools.ts`, `page/` | `run(args, around)`, the tool `check_odata_query`, the page | `command`, `mcp`, then `npm run check` | 350 |

## Notes for each

**1. The match.** A trial that passes all of the committee's cases works like this, and is fast enough. Compile every rule into numbered states: literal, range, call of a rule, choice, end; repeat counts are written out as copies. Keep a queue of (state, call, place). A call is (rule, start place) and holds the ends found and the callers waiting; every (state, call, place) is done once. Two things bring the speed: when a call is the last thing in a rule and the called rule has no `names`, go on under the caller's own call; and skip a choice whose first character cannot fit. The first keeps 500 conditions under the step limit. `at` is the furthest place reached by a literal or range that matched, also in a reading that was given up. Compile `GRAMMAR_TEXTS` once, at first use. The core rules of RFC 5234 are there when a grammar does not define them. Left recursion and empty repeats must end.

**2. Pieces.** Whether a blank may be dropped is tried out: drop it, match again, keep it dropped when `at` moves on. Share one count of steps between all matches of a `check`. Count brackets and signs before anything else, for `too-deep`. A bracket count also finds what the grammar misses: a key segment (`keyPathLiteral`) can swallow `any(i:i`, so `Items/any(i:i/Q gt 5` is right by the letter; it is `missing-bracket` here (module 3).

**3. Mistakes.** One small function for each family (operators, quotes, brackets, functions, old syntax, options), asked in a fixed order with the piece and `at`; the first that answers wins, `syntax` is last. Test each fix by matching again. Function names and how many values they take stand in one table; a test may compare it with the grammar.

**4. Outline.** The piece is known to be right, so read it by hand: operator precedence with loops, recursion only into brackets (at most 100 deep). `add`, `eq`, `and` are operators only after an operand; before one they are names.

**5. Metadata.** Build the member lists of all types once, base types first, circles cut. The path starts at the first segment that names a set of the service, so that `/v2.0/.../companies(...)/customers` works. Unknown types and open types: say nothing.

**6. Services.** A list of rules, each with code, severity, message and source; each rule is one function over the options. `or` in Business Central: the fields left and right of an `or` have to be one and the same field. `$schemaversion=2.1` allows `in` and nested functions. The list of Dataverse's own functions (`LastXDays`, `Between`, `In`, ...) is on the page `filter-rows`; take the names from there.

**7. Ways in.** `server.ts` and `lines.ts` stay as they are. Limits for `read`: 200,000 bytes for a query, 4,000,000 for `--file`, 200,000,000 for metadata. The page shows text with `textContent` only. Set `size-budget.json` a little above the real sizes and give `.github/ISSUE_TEMPLATE/problem.yml` a field for the query. At the end `npm run mutation` in parts, at most two minutes each (`npx stryker run --mutate src/core/<file>.ts`).
