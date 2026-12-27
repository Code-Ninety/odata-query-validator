import { check, type Options } from '../core/check.ts';
import { SERVICES } from '../core/services.ts';
import { chosenOptions, KINDS } from '../options.ts';
import { type Tool, ToolInputError } from './server.ts';

const ARGUMENTS = {
  query: { type: 'string', description: 'A URL, its query options, or a $filter expression.' },
  service: {
    type: 'string',
    enum: [...SERVICES],
    description: 'Adds the limits this service documents.',
  },
  metadata: {
    type: 'string',
    description: 'The text of the $metadata document (CSDL XML). Names are checked against it.',
  },
  from: {
    type: 'string',
    description: 'The entity set the options belong to, when the query has no path.',
  },
  as: {
    type: 'string',
    enum: [...KINDS],
    description: 'What the text is. Told from it if left out.',
  },
  strict: { type: 'boolean', description: 'Go by the letter of the grammar.' },
};

/** The query and the options, or a ToolInputError that says what to change. */
function chosen(args: Record<string, unknown>): [string, Options] {
  const unknown = Object.keys(args).find((name) => !Object.hasOwn(ARGUMENTS, name));
  if (unknown !== undefined) throw new ToolInputError(`Unknown argument: ${unknown}`);
  const { query } = args;
  if (typeof query !== 'string') throw new ToolInputError('"query" must be a string.');
  if (query.length > 65_536) {
    throw new ToolInputError('"query" is longer than 65,536 characters.');
  }
  try {
    return [query, chosenOptions(args, (name) => `"${name}"`)];
  } catch (error) {
    throw new ToolInputError(error instanceof Error ? error.message : String(error));
  }
}

const checkQuery: Tool = {
  name: 'check_odata_query',
  title: 'Check an OData query',
  description:
    'Checks an OData 4 query by the official OASIS grammar and says what to change. Places count UTF-16 units from 0. It does not run the query. Use it before sending a query you wrote.',
  inputSchema: {
    type: 'object',
    properties: ARGUMENTS,
    required: ['query'],
    additionalProperties: false,
  },
  outputSchema: {
    type: 'object',
    properties: {
      valid: { type: 'boolean', description: 'No error was found. Warnings may remain.' },
      findings: { type: 'array', items: { type: 'object' } },
    },
    required: ['valid', 'findings'],
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  call(args) {
    const [query, options] = chosen(args);
    const findings = check(query, options);
    return { valid: findings.every(({ severity }) => severity !== 'error'), findings };
  },
};

export const tools: readonly Tool[] = [checkQuery];
