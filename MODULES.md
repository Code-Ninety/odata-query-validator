# How it is built

`src/core/` is the checker. It uses neither Node nor the browser and has no dependencies. What it has to do stands in [SPEC.md](SPEC.md).

| Step | Files | What they do |
|---|---|---|
| Grammar | `abnf-parse`, `abnf`, `first`, `grammar`, `grammar-text` | Read the official rules and turn them into numbered states |
| Match | `match`, `chain`, `reading`, `depth` | Match a text against a rule: a queue, no recursion, one count of steps for a whole call |
| Pieces | `parts`, `pieces`, `even`, `blanks`, `places` | Split the query at `?` and `&`, even out what a client encodes, drop blanks. For every character they keep its place in the query |
| Mistakes | `mistakes`, `mistake-*`, `nested`, `context`, `suggest`, `words` | Say in plain words what is wrong. One small function for each kind; the first that answers wins, the grammar's own answer is last |
| Tree | `tokens`, `reader`, `expressions`, `options-read`, `outline`, `walk` | Read a piece that is right into options, items and expressions |
| Beyond the grammar | `lint`, `case` | Warnings for what the grammar takes and not every service does |
| Names | `xml`, `csdl`, `metadata`, `names`, `path-names`, `option-names`, `expression-names`, `lookup`, `values` | Read a `$metadata` file and look up every name of the query in it |
| Services | `services`, `service-rules`, `business-central`, `dataverse-*` | One function for each documented limit, with the page that states it |

Around it: `command.ts` and `bin.ts` (the command), `mcp/` (the MCP server), `page/` (the page, one file), `options.ts` (what a caller wrote, checked) and `show.ts` (a finding as text).

## How the match works

A call is a rule at a place. It holds the ends that were found and the callers that wait for them, so nothing is done twice and left recursion ends. Two things make it fast. When a call is the last thing in a rule, it goes on under the caller's own call. A choice whose first character cannot fit is skipped. A filter of more than 1,000 characters is matched condition by condition, because the grammar reads a chain of `and` and `or` in time that grows with the square of its length.

## Adding a rule

A mistake is a row in `test/tables/mistakes.ts` and a function in the `mistake-*` file of its kind. A limit of a service is a row in `test/tables/services.ts`, with its page, and a function in the file of that service.
