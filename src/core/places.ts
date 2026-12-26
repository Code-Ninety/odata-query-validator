import type { Piece } from './pieces.ts';

/** The place in the query behind the character that stands at `at` in the text of the piece. */
export function placeAfter({ places }: Piece, at: number, query: string): number {
  const start = places[at] ?? query.length;
  for (let next = at + 1; next < places.length; next += 1) {
    const place = places[next] as number;
    if (place > start) return place;
  }
  return start;
}
