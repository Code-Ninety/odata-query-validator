import type { LiteralType } from './outline.ts';

const KINDS: readonly (readonly [LiteralType, RegExp])[] = [
  ['null', /^null$/i],
  ['boolean', /^(?:true|false)$/i],
  ['number', /^(?:[+-]?\d+(?:\.\d+)?(?:e[+-]?\d+)?|-?INF|NaN)$/i],
  ['guid', /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i],
  ['date', /^-?\d{4,}-\d\d-\d\d$/],
  ['date-time', /^-?\d{4,}-\d\d-\d\dT/i],
  ['time', /^\d\d:\d\d/],
];

/** What a word without quotes is, if it is a value and not a name. */
export function literalType(word: string): LiteralType | undefined {
  return KINDS.find(([, pattern]) => pattern.test(word))?.[0];
}
