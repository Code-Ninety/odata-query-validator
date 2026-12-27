# Review, 27 December 2026

Read cold, by someone who did not build it: first SPEC.md, then every file of `src/`, then the tests. Everything was run. Each finding was reproduced before the code was changed: by a failing test, and 16 and 17, which take minutes or all the memory, by a script first. The tests stand in `test/`, most of them as rows in `test/tables/`.

## What was wrong

"Reproduced" is the query or the input that showed it.

### Wrong answers

| # | Finding | Reproduced | Now |
|---|---|---|---|
| 1 | A query encoded by Postman, a browser or `encodeURIComponent` was not judged. `%24filter` counted as an option of the service's own, so any mistake behind it was called right | `Customers?%24filter=Name%20=%205` gave "No mistakes found." | Encoded signs and letters outside a text stand for themselves. Every right query of the tests is also tested encoded |
| 2 | Without its `$`, an option was not judged: the grammar allows it as an option of the service's own | `filter=Name = 'x'`, `skip=-1`: a warning only | Judged like the one with `$` |
| 3 | A mistake behind the first one was reported, and the first one hidden | `$filter=Price ,eq 10M` blamed `10M` | Nothing behind the place where the grammar stops is reported; a property test holds it |
| 4 | A fix that made it worse: words cut in two | `Name eqq 'x'` became `Name eq q 'x'`, `Name equal 'x'` became `Name eq ual 'x'` | `eq` is offered |
| 5 | A fix that was no OData | `datetime'2026-01-01'` became `2026-01-01Z`; `guid'x'` became `x` | `2026-01-01T00:00:00Z`; no fix |
| 6 | `=` behind an option's name was called an operator | `$expand=Lines($top=x)`: `Write "eq"` | `$top takes a whole number, 0 or more.` |
| 7 | Right queries called wrong | `$search=Müller`, `note=it's&$top=1`, `geography'SRID=0;Point(1 2)'`, `/People/O'Neil`, `/$metadata`, `$select=a&&$top=1` | Taken |
| 8 | A right filter over several lines called wrong | `(a eq 1)`, line break, `and b eq 2` | A warning for the line break. Found by a mutation test |
| 9 | Functions and actions of the service called unknown sets | `WhoAmI()` with a `$metadata` file | Known, and what they answer is left alone |
| 10 | A description of OData 2 was read as if it were OData 4, and gave false errors | `Edmx Version="1.0"` | Refused, with words |
| 11 | Dataverse: `$levels` and `$search` inside $expand were not named, though the page says so. A slip in a function with its namespace was not seen | `$expand=a($levels=2)`, `Microsoft.Dynamics.CRM.LastXDay(...)` | Named |
| 12 | Business Central: the wrong `or` was marked; `$it/No` and `No` were two fields; schema versions after 2.1 were not known | `No eq '1' or (No eq '2' or Name eq 'x')` | The `or` that joins the two fields |
| 13 | Built-in functions with the wrong number of values were taken, because the grammar can read them as a key | `round() eq 1`, `now(1) gt a` | `round takes 1 value.` |
| 14 | A right filter of more than 1,000 characters called wrong: it is read condition by condition, and two brackets that are no pair were taken for one; fields named `and` or `or` were not known there | `(a eq 1 or ... ) eq (b or c)` | Same answer and same place as the whole grammar; a property test compares the two |
| 15 | A bracket too many was not seen behind some `any(...)`, because the grammar can swallow it as a key | `Items/any(i:i/a eq 1 and i/b) and b eq 1)` | Found |

### Hostile input

| # | Finding | Reproduced | Now |
|---|---|---|---|
| 16 | A small `$metadata` file could fill the memory and end the process: each type holds a copy of all inherited members | 20,000 types in a row, about 2 MB: out of memory at 2 GB | At most 2,000,000 members in all, then a RangeError |
| 17 | A query inside the limits kept the checker busy for minutes: each unknown name was compared with every field | 4,000 names against 20,000 fields: 155 seconds | A nearest name for the first 100 only, and a faster comparison: about 2 seconds |

### Words

The spec promises plain words. The fallback said `Expected: "$these", another character, "_", a letter or "%40".` It now says `Expected: a value or a name.` These mistakes had no words of their own and have them now: dates (`01/31/2026`, `2026-1-5`, a missing `Z`), `any(x > 5)` without a name, `Address.City`, `between`, `startswith` between two values, `not(` without a blank, `''x''`, two texts with an apostrophe, `$top=5` without `&`, `?` instead of `&`, a `/` in a key, a bracket of the wrong kind, `Name descendin`, all of this inside $expand too, and `@{...}` of Power Automate.

## What was looked for and not found

- Nothing from the input is run, opened or fetched. The page shows it as text, its policy refuses requests, and links come only from the checker's own list.
- No regular expression takes more than even time: 99 hostile texts of 65,000 characters, by the letter and not. The slowest, a `$search`, takes about 5 seconds on a quiet Mac and ends with `too-complex`; all others stay at 3 or below.
- Random changes to right and wrong queries, more than 600,000 calls in several runs: no crash, no place outside the query.
- The held-back cases were run before any change: the grammar part was right in every case. Of the 42 everyday queries, 6 failed (findings 4, 11 and 12, and words); all pass now.
- Each limit of Business Central and Dataverse was read again on the page it names.

## Left as it is

- `check` gives one mistake for each option or path. Fix it, and the next one shows. That is the spec.
- `$filter=a eq x y`: nobody can know what was meant, so the grammar's own answer stands.
- `Customers('1')('2')` alone, without `?` or `/`, is read as a filter. `--as url` says what it is.
- `Microsoft.Dynamics.CRM.` functions are compared with the 60 or so names of the page. A function of your own that is one letter away from one of them would be called a slip.
- The files that read ABNF (`abnf.ts`, `abnf-parse.ts`) refuse broken grammars, though only the official one is ever read. `npm run grammar` needs that when the grammar changes.

## Tools

- `npm run official` fetches the committee's three test files at a fixed commit, checks their hashes and writes `test/official/cases.json`. It needs `yaml` as a development tool: 2.9.1, because 2.8.2 has a known hole (GHSA-48c2-rrv3-qjmp).
- Mutation tests take too long for every push. They have their own workflow, once a week and by hand, and fail below 88%. Regular expressions and texts are not mutated: most such changes mean the same, and the words are tested as words.

## Numbers

27 December 2026, Node 24.7 on macOS, at the end of the review. `--page` came later: one test more, and the page is in the package, which is about 120,000 bytes now. The commands stand in `package.json`.

| What | Command | Result |
|---|---|---|
| Tests | `npm run coverage` | 2,616 of 2,616 |
| Official cases, same verdict and same character | `npm run official` | 1,054 of 1,054 (840, 201 and 13) |
| Official cases with one change, against the committee's own parser | held back, outside the project | 1,982 of 1,982 |
| Everyday queries | held back, outside the project | 42 of 42 (36 before the review) |
| Coverage | `npm run coverage` | statements 99.61%, branches 97.98%, functions 100%, lines 99.9% |
| Mutation tests on `src/core/` | `npx stryker run --mutate src/core/<file>.ts`, one file after the other | 4,050 of 4,476 changes found, 90.5% |
| Types, linter | `npm run types`, `npm run lint` | no finding |
| Known holes in packages | `npm audit` | 0 |
| Package | `npm run size` | 77,392 bytes, unpacked 269,454, page 40,091, no runtime dependency |
| Installed as a new user would | `npm run smoke` | library, types, command and MCP server work |
| Page | `npm run test:page` | works, sends nothing |

The mutation number is the sum of the last run of each file; some files were changed a little after their run. Of the 426 changes that no test found, those read one by one were mostly second guards: a condition that another one behind it makes good again, a limit that only saves time, a step limit whose tests are left out of that run because they are slow. Lowest: `path-names.ts` (72%), `reading.ts` (72%), `walk.ts` (76%), `reader.ts` (76%), `context.ts` (82%).

Not run: the workflows (no remote yet), `actionlint` and `zizmor` (not on this Mac), Linux and Windows.
