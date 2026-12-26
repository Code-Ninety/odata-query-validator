import { better } from './blanks.ts';
import type { Finding } from './finding.ts';
import type { Piece } from './pieces.ts';
import { placeAfter } from './places.ts';
import { read } from './reading.ts';
import { listed, quoted, wordAt } from './words.ts';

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

/** What is wrong with a piece by the grammar, in plain words. Empty when the grammar takes it. */
export function explain(piece: Piece, query: string): readonly Finding[] {
  const match = read(piece.rule, piece.text);
  if (match.outcome !== 'invalid') return [];
  return [blank(piece, match.at) ?? plain(piece, query, match.at, match.expected)];
}
