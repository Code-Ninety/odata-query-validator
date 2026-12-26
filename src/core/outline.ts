import { readOption } from './options-read.ts';
import type { Piece } from './pieces.ts';

/** A place in the query. */
export interface Span {
  readonly start: number;
  readonly end: number;
}

export interface Name extends Span {
  readonly text: string;
}

export type LiteralType =
  | 'null'
  | 'boolean'
  | 'number'
  | 'text'
  | 'guid'
  | 'date'
  | 'date-time'
  | 'time'
  | 'duration'
  | 'other';

export type Expression =
  | (Span & { readonly kind: 'literal'; readonly type: LiteralType; readonly text: string })
  /** `Customer/Name`, `$it/Name`, `@alias`, `Lines/$count`, `Lines/any(l: ...)`. */
  | (Span & { readonly kind: 'path'; readonly names: readonly Name[]; readonly lambda?: Lambda })
  /** `contains(Name,'x')`, `Microsoft.Dynamics.CRM.LastXDays(PropertyName='createdon',...)`. */
  | (Span & {
      readonly kind: 'call';
      readonly name: Name;
      readonly arguments: readonly Expression[];
    })
  | (Span & {
      readonly kind: 'binary';
      readonly operator: Name;
      readonly left: Expression;
      readonly right: Expression;
    })
  | (Span & { readonly kind: 'unary'; readonly operator: Name; readonly operand: Expression })
  /** `('a','b')` after `in`, and arrays and objects in JSON. */
  | (Span & { readonly kind: 'list'; readonly items: readonly Expression[] });

export interface Lambda {
  /** `any` or `all`. */
  readonly operator: Name;
  /** Both are missing in `Lines/any()`. */
  readonly variable?: Name;
  readonly body?: Expression;
}

/** An item of $select, $orderby or $expand, with the options in its brackets. */
export interface Item extends Span {
  readonly names: readonly Name[];
  readonly options: readonly Option[];
}

export interface Option extends Span {
  /** As written: `$filter`, `filter`, `$Filter`. */
  readonly name: Name;
  /** For $filter, and for each expression of $orderby and $compute. */
  readonly expressions: readonly Expression[];
  /** For $select and $expand. */
  readonly items: readonly Item[];
  /** Names made by `as` in $compute and $apply. */
  readonly aliases: readonly Name[];
  /** The value as the grammar reads it. */
  readonly value: string;
}

/** Brackets and signs nested deeper than this are not read. */
export const MAX_DEPTH = 100;

/**
 * Reads a piece the grammar has accepted, so that names, operators and functions can be looked at.
 * Places are places in the query. Not read: the insides of $apply and $search.
 */
export function outline(piece: Piece): Option {
  return readOption(piece);
}
