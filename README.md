# OData query validator for Business Central, Dataverse and SAP

[![Tests](https://github.com/Code-Ninety/odata-query-validator/actions/workflows/ci.yml/badge.svg)](https://github.com/Code-Ninety/odata-query-validator/actions/workflows/ci.yml) [![Security](https://github.com/Code-Ninety/odata-query-validator/actions/workflows/security.yml/badge.svg)](https://github.com/Code-Ninety/odata-query-validator/actions/workflows/security.yml)

This tool checks an OData query before you send it: it marks the exact character that is wrong and says in plain words what to write instead.

It is for people who write OData 4 filters and URLs in Power Automate, Excel, Postman, AL or JavaScript and get back "Bad Request" or "syntax error". You need Node.js 22 or newer. It has no other dependencies, needs no account and sends your query nowhere.

## Try it

```bash
npx odata-query-validator "balance > 1000 and city eq 'Berlin'"
```

```text
balance > 1000 and city eq 'Berlin'
        ^
error: ">" is not an OData operator. Write "gt".
  try: balance gt 1000 and city eq 'Berlin'
```

You can give it a filter on its own, as here, or the options (`$filter=...&$top=5`), or a whole URL.

A shell replaces `$filter` inside double quotes. Put queries with a `$` into a file, one in each line. With this as `queries.txt`:

```text
$filter=name eq 'O'Brien'
Customers?$expand=Orders($select=ID,$top=3)
$filter=substringof('x',Name)
```

```bash
npx odata-query-validator --file queries.txt
```

```text
$filter=name eq 'O'Brien'
                  ^
error: An apostrophe inside a text is written twice: ''.
  try: $filter=name eq 'O''Brien'
Customers?$expand=Orders($select=ID,$top=3)
                                   ^
error: Options inside brackets are parted by ";".
  try: Customers?$expand=Orders($select=ID;$top=3)
  source: https://docs.oasis-open.org/odata/odata/v4.01/os/part2-url-conventions/odata-v4.01-os-part2-url-conventions.html
$filter=substringof('x',Name)
        ^^^^^^^^^^^^^^^^^^^^^
error: "substringof" is OData 2 and 3. Write contains(Name,'x').
  try: $filter=contains(Name,'x')
  source: https://docs.oasis-open.org/odata/new-in-odata/v4.0/cn01/new-in-odata-v4.0-cn01.html
```

## Use it in the browser

This writes the checker as one HTML file:

```bash
npx odata-query-validator --page > checker.html
```

Open `checker.html`. It checks while you type, works without a network connection, and you can pass the file on to a colleague who has no Node.js.

![The page with a filter for Business Central: the word "or" is marked, and the text below says that Business Central does not take it between two different fields](https://raw.githubusercontent.com/Code-Ninety/odata-query-validator/main/docs/page.png)

## Business Central and Dataverse limits

A query can be correct OData and still be refused, because no service supports all of it. With `--service` the tool also reports what Microsoft documents as unsupported, with a link to the page that says so:

```bash
npx odata-query-validator --service business-central "City eq 'Berlin' or Name eq 'Contoso'"
```

```text
City eq 'Berlin' or Name eq 'Contoso'
                 ^^
error: Business Central does not take "or" between two different fields. Ask for each field on its own.
  source: https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/webservices/odata-known-limitations
```

| `--service` | What it reports |
| :--- | :--- |
| `business-central` | `or` between different fields, `any` and `all`, `in` and nested functions without `$schemaversion=2.1`, functions and operators that are not on Microsoft's list |
| `dataverse` | `$skip`, `$search`, `$format` and `$compute`, option names in capitals, options that do not work inside `$expand`, more than 15 `$expand` or 500 conditions, wildcards at the wrong end, `any` behind a lookup column, sorting by an aggregate, URLs over 32,768 characters, functions that are not on Microsoft's list |

The pages were read on 27 December 2026. [`test/tables/services.ts`](https://github.com/Code-Ninety/odata-query-validator/blob/main/test/tables/services.ts) holds an example and the page for each limit. There is no preset for SAP: its OData 4 queries are checked by the standard, and by your `$metadata` file if you give one.

## Check the names too

Save the answer of `<your service address>/$metadata` as a file, and the tool also finds names that do not exist and values of the wrong type:

```bash
npx odata-query-validator --metadata metadata.xml --from accounts "nme eq 'Contoso'"
```

```text
nme eq 'Contoso'
^^^
error: "account" has no field "nme". Did you mean "name"?
  try: name eq 'Contoso'
```

`--from` names the entity set. Leave it out when the query has a path, such as `accounts?$select=name`.

`--json` prints the findings for a program to read. The exit code is 0 when there is no mistake (there may be warnings), 1 when there is one, and 2 when the check could not run. `--help` lists all options.

## How we checked it

OASIS, the body behind OData, publishes the grammar of the language and test cases for it: 1,054 texts, each marked as right or as wrong at a certain character. The tool gives the same answer at the same character in all 1,054: 840 for OData itself, 201 for the aggregation extension and 13 for the temporal one. To repeat it, which downloads the cases and takes a few seconds:

```bash
git clone https://github.com/Code-Ninety/odata-query-validator.git
cd odata-query-validator
npm ci --ignore-scripts
npm run official
```

This score covers right or wrong and the place. The committee has no cases for the explanations, the suggested fixes or the limits of Business Central and Dataverse. Those are covered by [our own tests](https://github.com/Code-Ninety/odata-query-validator/tree/main/test).

Machines check every change, and [anyone can read the runs](https://github.com/Code-Ninety/odata-query-validator/actions):

- More than 2,600 tests, on Linux, macOS and Windows with Node.js 22, 24 and 26. They cover 99% of the lines.
- The 1,054 official cases, on every system.
- The browser page in Chrome: it works and sends nothing.
- CodeQL, a search for secrets in the whole history, and an audit of the tools for known holes.

## What it does not do

- It does not run the query. A query without mistakes can still return nothing, or be refused because of your permissions. To run one, use Postman or your browser.
- It does not check OData 2, which many SAP services still use. It points out old syntax such as `substringof`, but for those services test in SAP's own Gateway Client.
- It does not build queries. For Dataverse, [Dataverse REST Builder](https://github.com/GuidoPreite/DRB) does.
- It reports the first mistake in each part of a query. Fix it, and the next one shows.
- It does not read Power Automate expressions. Put a real value where `@{...}` stands.
- It does not check request bodies, and it does not look up names inside `$apply` and `$search`.
- A service can have limits it does not document. The tool cannot know those.
- The browser page has been tried in Chrome only.

## How it works

The tool reads your query with the official grammar itself, stored unchanged in [`grammar/`](https://github.com/Code-Ninety/odata-query-validator/tree/main/grammar), and notes the furthest character the grammar can reach. A set of small rules then looks at that place for known slips, such as `=` for `eq` or a missing bracket. A fix is only suggested when the query reads further with it. If no rule fits, you get the place and what the grammar expected there.

## Use it from JavaScript or an AI client

```js
import { check } from 'odata-query-validator';

for (const { severity, start, message } of check('$filter=balance > 1000')) {
  console.log(severity, start, message); // error 16 ">" is not an OData operator. Write "gt".
}
```

`npx odata-query-validator mcp` starts an MCP server with one tool, `check_odata_query`, so that an AI client can check a query it wrote. In the client's settings:

```json
{
  "mcpServers": {
    "odata": { "command": "npx", "args": ["-y", "odata-query-validator", "mcp"] }
  }
}
```

## Help and licence

[Issues](https://github.com/Code-Ninety/odata-query-validator/issues) | [Changelog](https://github.com/Code-Ninety/odata-query-validator/blob/main/CHANGELOG.md) | [Contributing](https://github.com/Code-Ninety/odata-query-validator/blob/main/CONTRIBUTING.md) | [Security](https://github.com/Code-Ninety/odata-query-validator/blob/main/SECURITY.md)

The code is under the [MIT licence](https://github.com/Code-Ninety/odata-query-validator/blob/main/LICENSE). The grammar and the test cases belong to OASIS and stay under [its terms](https://github.com/Code-Ninety/odata-query-validator/blob/main/LICENSE-OASIS.txt). Microsoft, SAP and OASIS did not make or approve this tool.

Maintained by [Code Ninety, Dynamics 365 consulting](https://codeninety.com/services/microsoft-dynamics-365-partner)
