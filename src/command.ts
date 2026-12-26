/** What the command needs from the outside, so that tests can stand in for the process. */
export interface Surroundings {
  version: string;
  /** Reads a file, or standard input for `-`. */
  read(path: string, maxBytes: number): Promise<string>;
  out(text: string): void;
  err(text: string): void;
  /** Answers MCP messages on standard input until it closes. */
  serve(): Promise<void>;
}

export const HELP = `Usage: odata-query-validator [options] <query>...
       odata-query-validator [options] --file <file>
       odata-query-validator mcp

Checks OData queries: a URL, its options, or a filter on its own.
Use - to read one query from standard input.

Options:
  --service <name>   add the limits a service documents: business-central, dataverse
  --metadata <file>  check the names against the service's $metadata file
  --from <set>       the entity set the options belong to, when the query has no path
  --as <kind>        what the text is: url, options, filter (told from the text by itself)
  --strict           go by the letter of the grammar: blanks and characters must be encoded
  --file <file>      read queries from a file, one in each line; # starts a remark
  --json             print the findings as JSON
  -h, --help         show this text
  -v, --version      show the version

In a shell, put a query with a $ in single quotes, or pass it on standard input.
"odata-query-validator mcp" starts an MCP server on standard input and output.

Exit codes: 0 no mistakes (there may be warnings), 1 mistakes found, 2 could not run.
`;

/** Runs the command and returns its exit code. */
export async function run(_args: string[], _around: Surroundings): Promise<number> {
  throw new Error('Not written yet.');
}
