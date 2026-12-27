# Changelog

## [0.1.0] - 2026-12-27

First version.

- Checks OData 4.0 and 4.01 queries by the official OASIS grammar: a URL, its options or a filter on its own. Marks the wrong characters, says what to change and suggests the fixed query.
- `--service business-central` and `--service dataverse`: limits documented by Microsoft, each with its page.
- `--metadata`: checks names and types against a `$metadata` file.
- `--page`: the checker as one HTML file for the browser. It sends nothing.
- Library for JavaScript and TypeScript, and an MCP server with one tool.
