import { parseArgs } from 'node:util';
import { check, MAX_LENGTH, type Options } from './core/check.ts';
import { chosenOptions } from './options.ts';
import { show } from './show.ts';

/** What the command needs from the outside, so that tests can stand in for the process. */
export interface Surroundings {
  version: string;
  /** Reads a file, or standard input for `-`. */
  read(path: string, maxBytes: number): Promise<string>;
  /** The page for the browser: one HTML file that needs no other. */
  page(): string;
  out(text: string): void;
  err(text: string): void;
  /** Answers MCP messages on standard input until it closes. */
  serve(): Promise<void>;
}

export const HELP = `Usage: odata-query-validator [options] <query>...
       odata-query-validator [options] --file <file>
       odata-query-validator --page > checker.html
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
  --page             write the checker as a page for the browser, one HTML file
  -h, --help         show this text
  -v, --version      show the version

In a shell, put a query with a $ in single quotes, or pass it on standard input.
"odata-query-validator mcp" starts an MCP server on standard input and output.

Exit codes: 0 no mistakes (there may be warnings), 1 mistakes found, 2 could not run.
`;

const QUERY_BYTES = 200_000;
const FILE_BYTES = 4_000_000;
const METADATA_BYTES = 200_000_000;
const LINE_END = /\r?\n$/;
const LINES = /\r?\n/;

const FLAGS = {
  service: { type: 'string' },
  metadata: { type: 'string' },
  from: { type: 'string' },
  as: { type: 'string' },
  strict: { type: 'boolean' },
  file: { type: 'string' },
  json: { type: 'boolean' },
  page: { type: 'boolean' },
  help: { type: 'boolean', short: 'h' },
  version: { type: 'boolean', short: 'v' },
} as const;

function parse(args: string[]) {
  return parseArgs({ args, options: FLAGS, allowPositionals: true });
}
type Values = ReturnType<typeof parse>['values'];

/** The queries of a file: one in each line, without empty lines and remarks. */
function inFile(text: string): string[] {
  return text
    .split(LINES)
    .filter((line) => line.trim() !== '' && !line.trimStart().startsWith('#'));
}

async function queriesOf(values: Values, positionals: string[], around: Surroundings) {
  const queries: string[] = [];
  for (const one of positionals) {
    const piped = one === '-';
    queries.push(piped ? (await around.read('-', QUERY_BYTES)).replace(LINE_END, '') : one);
  }
  if (values.file !== undefined) {
    queries.push(...inFile(await around.read(values.file, FILE_BYTES)));
  }
  if (queries.some((query) => query.length > MAX_LENGTH)) {
    throw new RangeError('A query is longer than 65,536 characters.');
  }
  return queries;
}

async function optionsOf(values: Values, around: Surroundings): Promise<Options> {
  const { service, as, from, strict, metadata: path } = values;
  const metadata = path === undefined ? undefined : await around.read(path, METADATA_BYTES);
  return chosenOptions({ service, as, from, strict, metadata }, (name) => `--${name}`);
}

function report(queries: string[], options: Options, json: boolean, around: Surroundings): number {
  const results = queries.map((query) => ({ query, findings: check(query, options) }));
  if (json) around.out(`${JSON.stringify(results, null, 2)}\n`);
  else {
    const shown = results.flatMap(({ query, findings }) => {
      return findings.map((finding) => show(query, finding));
    });
    around.out(shown.length === 0 ? 'No mistakes found.\n' : shown.join(''));
  }
  const wrong = results.some(({ findings }) => {
    return findings.some(({ severity }) => severity === 'error');
  });
  return wrong ? 1 : 0;
}

async function answer(args: string[], around: Surroundings): Promise<number> {
  const { values, positionals } = parse(args);
  if (values.help === true) {
    around.out(HELP);
    return 0;
  }
  if (values.version === true) {
    around.out(`${around.version}\n`);
    return 0;
  }
  if (values.page === true) {
    if (args.length > 1) throw new RangeError('--page stands alone.');
    around.out(around.page());
    return 0;
  }
  if (positionals[0] === 'mcp' && positionals.length === 1) {
    await around.serve();
    return 0;
  }
  const queries = await queriesOf(values, positionals, around);
  if (queries.length === 0) {
    around.err(HELP);
    return 2;
  }
  const options = await optionsOf(values, around);
  return report(queries, options, values.json === true, around);
}

/** Runs the command and returns its exit code. */
export async function run(args: string[], around: Surroundings): Promise<number> {
  try {
    return await answer(args, around);
  } catch (error) {
    around.err(`${error instanceof Error ? error.message : String(error)}\n`);
    return 2;
  }
}
