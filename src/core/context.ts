import { dropBlanks } from './blanks.ts';
import { even } from './even.ts';
import type { Finding, Fix } from './finding.ts';
import type { Piece } from './pieces.ts';
import { isStrict, read } from './reading.ts';

/** A piece that is being looked at. Every place is a place in the query. */
export interface Context {
  readonly piece: Piece;
  readonly query: string;
  readonly from: number;
  readonly to: number;
  /** Behind the `=` of an option; `from` for a path and a bare filter. */
  readonly valueFrom: number;
  /** The option's name without `$`, in lower case; empty for a path and a bare filter. */
  readonly option: string;
  /** Where the grammar stopped, and the same place behind the blanks that follow it. */
  readonly cursor: number;
  readonly next: number;
  readonly valid: boolean;
  /**
   * The query with the insides of quoted texts blanked out by `q`, so that a pattern finds only
   * what stands outside them. As long as the query.
   */
  readonly bare: string;
}

export type Family = (context: Context) => Finding | undefined;

const QUOTED = /'[^']*'?|"[^"]*"?/g;
const BLANKS = /\s*/y;
const DOLLAR = /^\$/;

function blankOut(found: string): string {
  const quote = found.charAt(0);
  const closed = found.length > 1 && found.endsWith(quote);
  const inside = 'q'.repeat(found.length - (closed ? 2 : 1));
  return `${quote}${inside}${closed ? quote : ''}`;
}

export function contextOf(piece: Piece, query: string): Context {
  const match = read(piece.rule, piece.text);
  const from = piece.places[0] ?? 0;
  const to = piece.places.at(-1) ?? query.length;
  const equals = piece.rule === 'queryOption' ? query.slice(from, to).indexOf('=') : -1;
  const cursor = match.outcome === 'invalid' ? (piece.places[match.at] ?? to) : to;
  BLANKS.lastIndex = cursor;
  BLANKS.exec(query);
  return {
    piece,
    query,
    from,
    to,
    valueFrom: equals < 0 ? from : from + equals + 1,
    option: piece.name.replace(DOLLAR, '').toLowerCase(),
    cursor,
    next: BLANKS.lastIndex,
    valid: match.outcome !== 'invalid',
    bare: query.slice(0, from) + query.slice(from, to).replace(QUOTED, blankOut) + query.slice(to),
  };
}

/** Whether the reader gets further in the piece after the change. */
export function helps({ piece, query, from, to, cursor }: Context, fix: Fix): boolean {
  if (query.slice(fix.start, fix.end) === fix.text || fix.start < from || fix.end > to)
    return false;
  const changed = query.slice(from, fix.start) + fix.text + query.slice(fix.end, to);
  const inPath = piece.rule === 'resourcePath' || piece.rule === 'odataUri';
  const strict = isStrict();
  const raw = even(changed, 0, changed.length, { strict, options: !inPath });
  const evened = strict ? raw : dropBlanks(piece.rule, raw, []);
  const match = read(piece.rule, evened.text);
  if (match.outcome !== 'invalid') return true;
  const grown = fix.text.length - (fix.end - fix.start);
  return (evened.places[match.at] ?? 0) - grown > cursor - from;
}

/** An error over `start` to `end`. The fix is left out where it does not help. */
export function error(
  context: Context,
  code: string,
  [start, end]: readonly [number, number],
  message: string,
  { text, source }: { readonly text?: string | undefined; readonly source?: string } = {},
): Finding {
  const fix = text === undefined ? undefined : { start, end, text };
  return {
    severity: 'error',
    code,
    start,
    end,
    message,
    ...(fix !== undefined && helps(context, fix) ? { fix } : {}),
    ...(source === undefined ? {} : { source }),
  };
}

/** The first match of `pattern` outside quotes that `wanted` accepts, in the value of the piece. */
export function findBare(
  { bare, valueFrom, to }: Context,
  pattern: RegExp,
  wanted: (found: RegExpExecArray) => boolean = () => true,
): RegExpExecArray | undefined {
  const search = new RegExp(pattern.source, `${pattern.flags.replace('g', '')}g`);
  search.lastIndex = valueFrom;
  const value = bare.slice(0, to);
  for (let found = search.exec(value); found !== null; found = search.exec(value)) {
    if (wanted(found)) return found;
    if (found[0] === '') search.lastIndex += 1;
  }
  return undefined;
}

export function span(found: RegExpExecArray): [number, number] {
  return [found.index, found.index + found[0].length];
}

/** Whether the grammar stopped at this match, or inside it. */
export function atStop({ cursor, next }: Context, found: RegExpExecArray): boolean {
  const end = found.index + found[0].length;
  return (found.index <= next && end > next) || end === cursor;
}
