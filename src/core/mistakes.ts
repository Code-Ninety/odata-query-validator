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
import { functionArguments, unknownFunction } from './mistake-functions.ts';
import { oldSyntax } from './mistake-old.ts';
import { symbolOperator, wordOperator } from './mistake-operators.ts';
import { options } from './mistake-options.ts';
import {
  badPercent,
  curlyQuotes,
  doubleQuotes,
  openQuote,
  plusAsSpace,
  rawInText,
} from './mistake-quotes.ts';
import type { Piece } from './pieces.ts';
import { placeAfter } from './places.ts';
import { isStrict, read } from './reading.ts';
import { listed, quoted, wordAt } from './words.ts';

/** Asked even where the grammar takes the piece: it takes more than any service does. */
const ALWAYS: readonly Family[] = [openQuote, rawInText, missingBracket];
/** By the letter, a quote the grammar takes is taken: it can be part of a key. */
const BY_THE_LETTER: readonly Family[] = [rawInText, missingBracket];

/** Asked in this order where the grammar stopped; the first that answers wins. */
const FAMILIES: readonly Family[] = [
  ...oldSyntax,
  ...options,
  doubleQuotes,
  curlyQuotes,
  openQuote,
  rawInText,
  badPercent,
  unknownFunction,
  functionArguments,
  symbolOperator,
  wordOperator,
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

/** The grammar's own answer. */
function plain(piece: Piece, query: string, at: number, expected: readonly string[]): Finding {
  const start = piece.places[at] ?? query.length;
  const wanted = expected.length === 0 ? '' : ` Expected: ${listed(expected)}.`;
  if (at >= piece.text.length) {
    const message = `The query ends too early.${wanted}`;
    return { severity: 'error', code: 'unfinished', start, end: start, message };
  }
  const message = `${quoted(wordAt(query, start))} cannot stand here.${wanted}`;
  const end = placeAfter(piece, at, query);
  return { severity: 'error', code: 'syntax', start, end, message };
}

function ask(families: readonly Family[], context: Context): Finding | undefined {
  for (const family of families) {
    const found = family(context);
    if (found !== undefined) return found;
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
