import type { Piece } from './pieces.ts';

/** The place in the query behind the character that stands at `at` in the text of the piece. */
export function placeAfter({ ends }: Piece, at: number, query: string): number {
  return ends[at] ?? query.length;
}
