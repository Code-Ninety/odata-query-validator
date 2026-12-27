import { caseWarnings } from './case.ts';
import { tooDeepAt } from './depth.ts';
import type { Finding } from './finding.ts';
import { odataGrammar } from './grammar.ts';
import { lint } from './lint.ts';
import { type Match, match, type Names } from './match.ts';
import type { Metadata } from './metadata.ts';
import { explain } from './mistakes.ts';
import { checkNames } from './names.ts';
import { MAX_DEPTH, outline } from './outline.ts';
import { type Kind, type Piece, splitQuery } from './pieces.ts';
import { read, TooComplex, withReading } from './reading.ts';
import { checkService, type Service } from './services.ts';

/** The longest query that is read, in UTF-16 units. Dataverse stops at 65,536 characters. */
export const MAX_LENGTH = 65_536;
/** The most findings of one call. */
const MOST = 100;
const OUTLINED: ReadonlySet<string> = new Set(['queryOption', 'boolCommonExpr']);

export interface Options {
  /** What the text is. Left out, it is told from the text itself: see SPEC.md. */
  readonly as?: Kind | undefined;
  /** Adds the limits this service documents. */
  readonly service?: Service | undefined;
  /** Checks the names in the query against this description. */
  readonly metadata?: Metadata | undefined;
  /** The entity set the options belong to, when the query has no path. */
  readonly from?: string | undefined;
  /** Reads the text by the letter of the grammar: no leniency for blanks and unencoded characters. */
  readonly strict?: boolean | undefined;
}

const PLACEHOLDER =
  'Power Automate fills in "@{...}" before it sends the query. Check the query with a value in its place.';
const EMPTY = "The query is empty. Write a filter such as Name eq 'x', or options such as $top=5.";

function refuse(query: string, { from, metadata }: Options): void {
  if (query.length > MAX_LENGTH) {
    throw new RangeError('The query is longer than 65,536 characters.');
  }
  // Without metadata there is nothing for "from" to name.
  if (from !== undefined && metadata !== undefined && !metadata.sets.has(from)) {
    throw new RangeError('The metadata has no entity set of the name given as "from".');
  }
}

function alone(code: string, place: number, message: string): Finding {
  return { severity: 'error', code, start: place, end: place, message };
}

function judge(query: string, options: Options): Finding[] {
  const { pieces, findings } = splitQuery(query, options);
  const found = [...findings];
  if (pieces.length === 0) found.push(alone('unfinished', query.length, EMPTY));
  for (const piece of pieces) found.push(...explain(piece, query));
  const placeholder = query.indexOf('@{');
  if (placeholder >= 0 && found.some(({ severity }) => severity === 'error')) {
    return [{ ...alone('placeholder', placeholder, PLACEHOLDER), end: placeholder + 2 }];
  }
  found.push(...lint(pieces, query));
  found.push(...beyondGrammar(pieces, query, options));
  return found;
}

/** What can only be asked about a piece that the grammar takes: names, limits of a service, case of keywords. */
function beyondGrammar(pieces: readonly Piece[], query: string, options: Options): Finding[] {
  const { metadata, from, service } = options;
  const taken = (piece: Piece) => read(piece.rule, piece.text).outcome !== 'invalid';
  const found: Finding[] = [];
  const outlines = pieces.filter((piece) => OUTLINED.has(piece.rule) && taken(piece)).map(outline);
  for (const option of outlines) found.push(...caseWarnings(option));
  if (service !== undefined) found.push(...checkService(service, query, outlines));
  if (metadata === undefined) return found;
  const path = pieces.find((piece) => !OUTLINED.has(piece.rule));
  if (path === undefined || taken(path)) {
    found.push(...checkNames(path, outlines, metadata, from));
  }
  return found;
}

/** In the order of the text. A service's own word on the case of a name replaces the general one. */
function ordered(found: readonly Finding[]): Finding[] {
  const service = found.filter(({ code }) => code === 'dataverse-option-case');
  const named = new Set(service.map(({ start }) => start));
  const kept = found.filter(({ code, start }) => code !== 'lower-case' || !named.has(start));
  return kept.sort((a, b) => a.start - b.start).slice(0, MOST);
}

/** Checks a query: a URL, its options, or a filter on its own. Findings stand in the order of the text. */
export function check(query: string, options: Options = {}): Finding[] {
  refuse(query, options);
  if (query.trim() === '') return [alone('unfinished', 0, EMPTY)];
  const deep = tooDeepAt(query);
  if (deep >= 0) {
    const message = `More than ${MAX_DEPTH} brackets or signs stand inside each other. The query was not judged.`;
    return [alone('too-deep', deep, message)];
  }
  try {
    const found = withReading(options.strict === true, () => judge(query, options));
    return ordered(found);
  } catch (error) {
    if (!(error instanceof TooComplex)) throw error;
    const message = 'This query takes more steps to read than are allowed. It was not judged.';
    return [alone('too-complex', 0, message)];
  }
}

/** Matches a text against one rule of the official OData grammar, by the letter. */
export function matchRule(rule: string, text: string, names?: Names): Match {
  return match(odataGrammar(), rule, text, names === undefined ? {} : { names });
}
