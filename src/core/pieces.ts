import type { Finding } from './finding.ts';

export type Kind = 'url' | 'options' | 'filter';

/** A part of the query that is read on its own: the path, or one option. */
export interface Piece {
  /** The rule of the grammar that has to match `text`. */
  readonly rule: string;
  /** The option's name as written, such as `$filter`. Empty for a path and for a bare filter. */
  readonly name: string;
  /** What the grammar reads: the piece with its harmless differences evened out. */
  readonly text: string;
  /** For every character of `text`, and for its end, the place in the query it stands for. */
  readonly places: readonly number[];
}

/** Splits a query at `?` and `&` and evens out what every client encodes on its own. */
export function splitQuery(
  _query: string,
  _options: { readonly as?: Kind | undefined; readonly strict?: boolean | undefined } = {},
): { readonly pieces: readonly Piece[]; readonly findings: readonly Finding[] } {
  throw new Error('Not written yet.');
}
