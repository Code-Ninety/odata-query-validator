import type { Grammar } from './abnf.ts';

/** For some rules, the only texts they may match. An empty list: the rule matches nothing. */
export type Names = Readonly<Record<string, readonly string[]>>;

export type Match =
  | { readonly outcome: 'valid' }
  | {
      readonly outcome: 'invalid';
      /** The first character that cannot stand where it stands; the length when the text ends too early. */
      readonly at: number;
      /** What was tried at that place: names of rules in lower case, and literals in double quotes. */
      readonly expected: readonly string[];
    }
  /** The text needed more steps than allowed. Nothing is known about it. */
  | { readonly outcome: 'too-complex' };

export const MAX_STEPS = 10_000_000;

/** Whether `rule` can match all of `text`. Throws a RangeError for a rule the grammar does not have. */
export function match(
  _grammar: Grammar,
  _rule: string,
  _text: string,
  _options: { readonly names?: Names; readonly maxSteps?: number } = {},
): Match {
  throw new Error('Not written yet.');
}
