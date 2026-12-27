# Review, 27 December 2026

Read cold, by someone who did not build it: first SPEC.md, then every file of `src/`, then the tests. Everything was run. Each finding below was first a failing test; then the code was changed. The tests stand in `test/`, most of them as rows in `test/tables/`.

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
| 7 | Right queries called wrong | `$search=Müller`, `note=it's&$top=1`, `geography'SRID=0;Point(1 2)'`, `/$metadata`, `$select=a&&$top=1` | Taken |
| 8 | A right filter over several lines called wrong | `(a eq 1)`, line break, `and b eq 2` | A warning for the line break. Found by a mutation test |
| 9 | Functions and actions of the service called unknown sets | `WhoAmI()` with a `$metadata` file | Known, and what they answer is left alone |
| 10 | A description of OData 2 was read as if it were OData 4, and gave false errors | `Edmx Version="1.0"` | Refused, with words |
| 11 | Dataverse: `$levels` and `$search` inside $expand were not named, though the page says so. A slip in a function with its namespace was not seen | `$expand=a($levels=2)`, `Microsoft.Dynamics.CRM.LastXDay(...)` | Named |
| 12 | Business Central: the wrong `or` was marked; `$it/No` and `No` were two fields; schema versions after 2.1 were not known | `No eq '1' or (No eq '2' or Name eq 'x')` | The `or` that joins the two fields |
| 13 | Built-in functions with the wrong number of values were taken, because the grammar can read them as a key | `round() eq 1`, `now(1) gt a` | `round takes 1 value.` |

### Hostile input

| # | Finding | Reproduced | Now |
|---|---|---|---|
| 14 | A small `$metadata` file could fill the memory and end the process: each type holds a copy of all inherited members | 20,000 types in a row, about 2 MB: out of memory at 2 GB | At most 2,000,000 members in all, then a RangeError |
| 15 | A query inside the limits kept the checker busy for minutes: each unknown name was compared with every field | 4,000 names against 20,000 fields: 155 seconds | A nearest name for the first 100 only, and a faster comparison: about 2 seconds |

### Words

The spec promises plain words. The fallback said `Expected: "$these", another character, "_", a letter or "%40".` It now says `Expected: a value or a name.` These mistakes had no words of their own and have them now: dates (`01/31/2026`, `2026-1-5`, a missing `Z`), `any(x > 5)` without a name, `Address.City`, `between`, `startswith` between two values, `not(` without a blank, `''x''`, two texts with an apostrophe, `$top=5` without `&`, `?` instead of `&`, a `/` in a key, a bracket of the wrong kind, `Name descendin`, all of this inside $expand too, and `@{...}` of Power Automate.

## What was looked for and not found

- Nothing from the input is run, opened or fetched. The page shows it as text, its policy refuses requests, and links come only from the checker's own list.
- No regular expression takes more than even time: 95 hostile texts of 65,000 characters, by the letter and not. The slowest, a `$search`, takes about 5 seconds and ends with `too-complex`; all others stay below 3.
- Two minutes of random changes to right and wrong queries, about 500,000 calls: no crash, no place outside the query.
- The held-back cases were run before any change: the grammar part was right in every case. Of the everyday queries, 6 of 47 failed (findings 4, 11 and 12, and words); all pass now.
- Each limit of Business Central and Dataverse was read again on the page it names.

## Left as it is

- `check` gives one mistake for each option or path. Fix it, and the next one shows. That is the spec.
- `$filter=a eq x y`: nobody can know what was meant, so the grammar's own answer stands.
- `Customers('1')('2')` alone, without `?` or `/`, is read as a filter. `--as url` says what it is.
- `Microsoft.Dynamics.CRM.` functions are compared with the 60 or so names of the page. A function of your own that is one letter away from one of them would be called a slip.
- The files that read ABNF (`abnf.ts`, `abnf-parse.ts`) refuse broken grammars, though only the official one is ever read. `npm run grammar` needs that when the grammar changes.

## Tools

- `npm run official` fetches the committee's three test files at a fixed commit, checks their hashes and writes `test/official/cases.json`. It needs `yaml` as a development tool: 2.9.1, because 2.8.2 has a known hole (GHSA-48c2-rrv3-qjmp).
- Mutation tests take too long for every push. They have their own workflow, once a week and by hand. Regular expressions and texts are not mutated: most such changes mean the same, and the words are tested as words.

