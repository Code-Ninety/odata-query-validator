# What this is

For people who write OData 4 queries for Dynamics 365 Business Central, Dataverse, SAP and other services: in Power Automate, Excel, Postman, AL, JavaScript. The server answers "syntax error" or "Bad Request". This tool marks the wrong characters and says what to write instead.

It is right when it agrees with the grammar of the OASIS committee: same verdict, same character. It never sends the query anywhere.

## Interface

```ts
check(query, { as?, service?, metadata?, from?, strict? }): Finding[]      // [] = nothing found
readMetadata(xml): Metadata            // throws SyntaxError with line and column
matchRule(rule, text, names?): Match   // one rule of the grammar, by the letter
```

The types stand in `src/core/*.ts`. Places are UTF-16 units from 0; messages count characters from 1. `check` throws a RangeError for more than 65,536 units, or an unknown `from`; wrong text never throws. `from` without `metadata` is ignored by `check` (the command and the MCP tool refuse it). At most 100 findings, sorted by `start`, with a nearest name for the first 100 unknown names. A piece gives at most one `error` by the grammar; names and service limits are looked up only in pieces the grammar takes.

Command, exit codes and options: `HELP` in `src/command.ts`. For each finding it prints the query, `^` under the wrong part, `error: ` or `warning: ` and the message, then `  try: ` with the query after the fix and `  source: `. Control and direction characters are printed as `·`; at most 120 characters around the mistake are shown. MCP: one tool, `check_odata_query`, with the same options (`metadata` as text) and `{ valid, findings }` as the answer; `valid` means no error.

`--page` writes the page to standard output: one HTML file, in ASCII, so that a Windows shell cannot spoil it. Page: a text field "Your query", a "Service" choice, a file field "Your $metadata file" and one for the set; the mistake inside a `<mark>`, a button "Fix it", "No mistakes found." or "1 mistake". Its source holds the text of LICENSE-OASIS.txt as a comment.

## How a query is read

1. **What it is** (`as`), the first that fits: `http(s)://`, an address; a start of `$metadata`, `$batch` or `$entity`, also with a `/` in front, the whole text by the rule `odataRelativeUri`; a start of `?`, of `$name` with or without `=` (`%24name` too), of `@name=` or of a system option without its `$`, or a later `&$`, options; a start of `/` or a `?` outside quotes, a path; everything else a filter. `Customers?$top=1&$skip=2` is a path: a `?` before the first `&` decides.
2. **Pieces.** Path (`resourcePath`, or `odataUri` with an address) and each option (`queryOption`) are read on their own, as OData part 2, 2.1 splits them. `&` does not split inside quotes (`raw-ampersand`) or brackets, or as `&&`; `&$name=` and `&@name=` split wherever a quote was left open, and inside brackets too, except in $expand and $select, where `;` was meant (`expand-separator`).
3. **Evening out**, with `places` leading back to the query. Percent-encoded letters, digits, `-._~` are decoded, as the grammar asks. Unless `strict`: what a client has encoded outside a text (a blank, `$ / = @`, letters beyond ASCII) stands for itself, but not in `$skiptoken`, `$deltatoken`, `$id` and options of the service's own, which only the service can read; characters every client encodes on its own (blanks, line breaks, anything beyond ASCII, `"<>\^`{|}[]`, and in options `/?`) count as encoded inside quotes; letters beyond ASCII in names count as letters, as the comment at `odataIdentifier` allows, and so do those in `$search`; what stands in `geography'…'` and `geometry'…'` stays as it is; `%7B` to `%7F` in a text are taken, which the rule `pct-encoded-no-SQUOTE` leaves out although `pct-encoded-no-DQUOTE` has them. A blank the grammar does not want is dropped with a warning when the reader then gets further; so is a run of blanks with a line break beside `? & = , ; ( )`. An option without its `$` (`filter=…`) could be one of the service's own, and the grammar then takes any value; it is judged like the one with `$`.
4. **The match.** All readings of the grammar count, not only the first: without a service's names nobody knows whether `Lines/any(...)` is a function or a key. `at` is the furthest place any reading reached. A name is checked against `names` when its rule ends, but not an empty match. This gives the committee's answer in all of its cases.
5. **The words.** `start` is the grammar's own place or lies before it, where the cause does (an unknown function, the opening quote). What stands behind the grammar's place is not reported: the first mistake counts. A `fix` is offered only when the checker reads further after it. When the query holds `@{`, which Power Automate fills in before sending, and is not right as it stands, `placeholder` is the only answer.

## Codes

Severity `error`, unless marked (w) for `warning`. The tables in `test/tables/` show each one.

| Code | Says |
|---|---|
| `symbol-operator`, `word-operator` | `">" is not an OData operator. Write "gt".` For `like` and `contains` between two values: `Write contains(Name,'x').` |
| `double-quotes`, `curly-quotes`, `apostrophe`, `unclosed-text` | Texts stand in `'`, not in `"`, `‘’` or `''…''`; an apostrophe inside is written twice, `''` |
| `raw-ampersand`, `raw-hash`, `raw-slash`, `bad-percent`, `raw-plus` (w), `plus-as-space` | `&`, `#`, `%`, `+` in a text, `/` in a key and the `+` of an offset are `%26`, `%23`, `%25`, `%2B`, `%2F` |
| `missing-bracket`, `extra-bracket`, `list-brackets`, `missing-space`, `extra-space` (w), `line-break` (w), `empty-item`, `unfinished` | What is missing or too much, and the character where an open bracket stands |
| `unknown-function`, `function-arguments`, `lambda-variable` | The nearest known function, also inside the brackets of $expand; how many values it takes; `any` and `all` need a name and a colon |
| `wrong-date`, `dotted-path` | A date is `2026-01-31`, a date and time ends with `Z` or an offset; a path is `Address/City`, not `Address.City` |
| `old-syntax` | OData 2 and 3: `substringof`, `datetime'…'`, `guid'…'`, `10M`, `$inlinecount` |
| `unknown-option`, `repeated-option`, `wrong-value`, `sort-direction`, `expand-separator` | Names of options; whole number, `true` or `false`; `asc`, `desc`; `;` between options in brackets. All of them also inside $expand |
| `option-separator`, `own-option` (w) | `&` between the options of a query, `?` behind the path; `Customers&$top=1` and `??$top=1` are read as options of the service's own |
| `missing-dollar` (w), `lower-case` (w) | OData 4.0 services need `$` and lower case (part 2, 5.1 and 5.1.1.1) |
| `placeholder` | `@{…}` of Power Automate: check the query with a value in its place |
| `unknown-set`, `unknown-field`, `not-a-relation`, `not-a-collection`, `needs-any`, `wrong-type`, `names-not-checked` (w) | Only with `metadata`. `wrong-type`: a field compared with a value of another kind, such as a number in quotes. Dates against date-times are left alone. What functions and actions such as `WhoAmI()` answer is not looked up |
| `bc-…`, `dataverse-…` | Only with `service`: one row for each in `test/tables/services.ts`, with the page of Microsoft that says so. "Not listed" (w) means: the page lists what works, and this is not on it |
| `too-deep`, `too-complex` | More than 100 brackets or signs inside each other; more steps than allowed. The query was not judged, and is not called right |
| `syntax` | Anything else: `"y" cannot stand here. Expected: an operator such as eq or and.` At most five things, in words; at most 40 characters of the query |

A suggestion is the nearest name, ignoring case: at most 2 changes and at most a third of its length; first the short list `lower`, `upper`, `len`, `sort`, `order`, `limit`, `where`, `fields`, `include`.

## Hostile input

- The match keeps its own queue: no recursion over the input. 5,000,000 steps for one call of `check`, trials of fixes included, then `too-complex`. The slowest text found takes about 5 seconds, a $search of 65,000 characters; all others stay below 3.
- Metadata: at most 50,000,000 units, and 2,000,000 members with the inherited ones, because each type holds those of its base types; own reader without recursion; a description of OData 2 or 3 is refused; no document type declarations, only the five named entities and character references. Files for the command: UTF-8, size limits.
- No regular expression runs over input in more than even time. Names from input are kept in `Map` and `Set`, never as keys of plain objects.
- Nothing from the input is run, opened or fetched. Error messages hold no metadata beyond names, and no path but the one that was typed.

## What it does not do

It does not run the query, know the user's rights or see data. It checks OData 4.0 and 4.01, not OData 2 (many SAP services): old syntax is named, not judged. It does not look inside `$apply` and `$search` for names or service limits. A service can refuse a right query for reasons it does not document. No CSDL in JSON. No request bodies.
