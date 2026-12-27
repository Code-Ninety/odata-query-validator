import { better } from './blanks.ts';
import { type Context, contextOf, type Family } from './context.ts';
import type { Finding } from './finding.ts';
import {
  emptyItem,
  extraBracket,
  listBrackets,
  missingBracket,
  missingSpace,
} from './mistake-brackets.ts';
import { dates } from './mistake-dates.ts';
import { functionArguments, lambdaVariable, unknownFunction } from './mistake-functions.ts';
import { oldSyntax } from './mistake-old.ts';
import { dottedPath, misspeltOperator, symbolOperator, wordOperator } from './mistake-operators.ts';
import { options } from './mistake-options.ts';
import {
  badPercent,
  curlyQuotes,
  doubledQuotes,
  doubleQuotes,
  openQuote,
  plusAsSpace,
  rawInText,
  slashInKey,
  splitText,
} from './mistake-quotes.ts';
import type { Piece } from './pieces.ts';
import { placeAfter } from './places.ts';
import { isStrict, read } from './reading.ts';
import { listed, quoted, wordAt } from './words.ts';

/** Asked even where the grammar takes the piece: it takes more than any service does. */
const ALWAYS: readonly Family[] = [
  openQuote,
  rawInText,
  extraBracket,
  missingBracket,
  functionArguments,
];
/** By the letter, a quote the grammar takes is taken: it can be part of a key. */
const BY_THE_LETTER: readonly Family[] = [rawInText, extraBracket, missingBracket];

/** Asked in this order where the grammar stopped; the first that answers wins. */
const FAMILIES: readonly Family[] = [
  ...oldSyntax,
  ...options,
  doubleQuotes,
  curlyQuotes,
  doubledQuotes,
  splitText,
  openQuote,
  rawInText,
  slashInKey,
  badPercent,
  unknownFunction,
  lambdaVariable,
  functionArguments,
  ...dates,
  symbolOperator,
  wordOperator,
  misspeltOperator,
  dottedPath,
  plusAsSpace,
  listBrackets,
  emptyItem,
  extraBracket,
  missingSpace,
  missingBracket,
];

/** Read by the letter, a blank that is in the way is the mistake, even where the reader got past it. */
function blank(piece: Piece, at: number): Finding | undefined {
  const found = better(piece.rule, piece, at)?.[1];
  if (found === undefined || found.start > (piece.places[at] as number)) return undefined;
  return { ...found, severity: 'error', code: 'syntax' };
}

const OPERATOR_LAST =
  /(?<=[\s)])(?:and|or|not|eq|ne|gt|ge|lt|le|in|has|add|sub|mul|div|divby|mod)$/i;

/** The grammar's own answer. */
function plain(piece: Piece, query: string, at: number, expected: readonly string[]): Finding {
  const start = piece.places[at] ?? query.length;
  const wanted = expected.length === 0 ? '' : ` Expected: ${listed(expected)}.`;
  if (at >= piece.text.length) {
    const operator = OPERATOR_LAST.exec(query.slice(Math.max(0, start - 12), start))?.[0];
    const message =
      operator === undefined
        ? `The query ends too early.${wanted}`
        : `The query ends too early. Something has to stand behind ${quoted(operator)}.`;
    return { severity: 'error', code: 'unfinished', start, end: start, message };
  }
  const word = wordAt(query, start);
  const message = `${quoted(word)} cannot stand here.${wanted}`;
  const until = Math.min(start + word.length, piece.places.at(-1) as number);
  const end = Math.max(until, placeAfter(piece, at, query));
  return { severity: 'error', code: 'syntax', start, end, message };
}

function ask(families: readonly Family[], context: Context): Finding | undefined {
  for (const family of families) {
    const found = family(context);
    // What stands behind the grammar's own place is not the first mistake.
    const first = found?.code === 'missing-bracket' || (found?.start ?? 0) <= context.next;
    if (found !== undefined && first) return found;
  }
  return undefined;
}

/** What is wrong with a piece by the grammar, in plain words. Empty when the grammar takes it. */
export function explain(piece: Piece, query: string): readonly Finding[] {
  const match = read(piece.rule, piece.text);
  if (match.outcome !== 'invalid') {
    const beyond = ask(isStrict() ? BY_THE_LETTER : ALWAYS, contextOf(piece, query));
    return beyond === undefined ? [] : [beyond];
  }
  const found = ask(FAMILIES, contextOf(piece, query));
  return [found ?? blank(piece, match.at) ?? plain(piece, query, match.at, match.expected)];
}
