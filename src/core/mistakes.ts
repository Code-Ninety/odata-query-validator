import type { Finding } from './finding.ts';
import type { Piece } from './pieces.ts';

/** What is wrong with a piece by the grammar, in plain words. Empty when the grammar takes it. */
export function explain(_piece: Piece, _query: string): readonly Finding[] {
  throw new Error('Not written yet.');
}
