import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { LONG, matchChain } from '../src/core/chain.ts';
import { odataGrammar } from '../src/core/grammar.ts';
import { type Match, match } from '../src/core/match.ts';

const whole = (rule: string, text: string): Match => match(odataGrammar(), rule, text);
/** Undefined: the caller reads the text as a whole. */
const chained = (rule: string, text: string): Match =>
  matchChain(rule, text, whole) ?? whole(rule, text);
const place = (found: Match | undefined) =>
  found?.outcome === 'invalid' ? found.at : found?.outcome;

const PARTS = [
  'a eq 1',
  "contains(Name,'x%20and%20y')",
  "Name eq '(or'",
  '(a eq 1 or b eq 2)',
  'not (a eq 1)',
  'Items/any(i:i/a eq 1 and i/b)',
  'a in (1,2)',
  'orOrder',
  '(  a eq 1\tand b  )',
];
const WRONG = ['a eq', '= 1', "'open", '(a eq 1', 'a eq 1)', '', 'and'];

/** With a bracket too many, the grammar can take `any(` for the beginning of a key. */
const BALANCED = WRONG.filter((part) => !/[()]/.test(part));

/** Long enough to be read condition by condition, and short enough to be read as a whole too. */
const long = (parts: readonly string[], word = ' and ') => {
  const repeated: string[] = [];
  while (repeated.join(word).length <= LONG) repeated.push(...parts);
  return repeated.join(word);
};

describe('a long filter gets the answer of the whole grammar', () => {
  test.each(PARTS)('right: %s', (part) => {
    for (const text of [long([part]), long([part, 'b'], ' or '), `$filter=${long([part])}`]) {
      const rule = text.startsWith('$') ? 'queryOption' : 'boolCommonExpr';
      expect(matchChain(rule, text, whole)).toEqual({ outcome: 'valid' });
      expect(whole(rule, text).outcome).toBe('valid');
    }
  });

  test.each(WRONG)('wrong: %j', (part) => {
    const right = long(['a eq 1']);
    for (const text of [
      `${right} and ${part}`,
      `${right} and ${part} and b`,
      `${part} or ${right}`,
    ]) {
      expect([text.slice(-30), place(chained('boolCommonExpr', text))]).toEqual([
        text.slice(-30),
        place(whole('boolCommonExpr', text)),
      ]);
      const option = `$filter=${text}`;
      expect(place(chained('queryOption', option))).toBe(place(whole('queryOption', option)));
    }
  });

  test.each(['a eq and', 'or eq or', 'and eq 1 or or eq 2'])('names like operators: %s', (part) => {
    for (const text of [long([part]), `${long(['a eq 1'])} and ${part} and b`]) {
      expect(place(chained('boolCommonExpr', text))).toBe('valid');
      expect(place(whole('boolCommonExpr', text))).toBe('valid');
    }
  });

  test('inside brackets, with blanks in them', () => {
    const chain = long(['a eq 1', 'b eq 2'], ' or ');
    for (const text of [`(${chain})`, `( ${chain}  )`, `c and (${chain}) and d`]) {
      expect(matchChain('boolCommonExpr', text, whole)).toEqual({ outcome: 'valid' });
    }
    for (const text of [
      `(${chain} or =)`,
      `( ${chain} or c =)`,
      `c and ( ${chain} or c = 1) and d`,
    ]) {
      expect(place(chained('boolCommonExpr', text))).toBe(text.indexOf('='));
    }
  });

  test('a part that begins and ends with a bracket is not always one pair', () => {
    const chain = long(['a eq 1'], ' or ');
    for (const text of [
      `(${chain}) eq (b or c) and d`,
      `d and (b) eq (${chain})`,
      `((${chain}))`,
      `(a eq 1 and ${long(['b/any(i:i and c)'])}`,
    ]) {
      expect(place(chained('boolCommonExpr', text))).toBe(place(whole('boolCommonExpr', text)));
    }
  });

  test('any mixture', async () => {
    const parts = fc.array(fc.constantFrom(...PARTS, ...PARTS, ...BALANCED), {
      minLength: 1,
      maxLength: 6,
    });
    await fc.assert(
      fc.property(parts, fc.constantFrom(' and ', ' or ', '\tand  '), (some, word) => {
        const text = long(some, word);
        expect(place(chained('boolCommonExpr', text))).toBe(place(whole('boolCommonExpr', text)));
      }),
      { numRuns: 60 },
    );
  });
});

describe('what is not a long chain is left to the whole grammar', () => {
  test.each([
    ['boolCommonExpr', 'a eq 1 and b'],
    ['boolCommonExpr', `a eq '${'x'.repeat(LONG)}'`],
    ['boolCommonExpr', `(a eq '${'x'.repeat(LONG)}')`],
    ['queryOption', `$select=${'a,'.repeat(LONG)}b`],
    ['queryOption', `$search=${'a and '.repeat(LONG)}b`],
    ['resourcePath', `${'a and '.repeat(LONG)}b`],
  ])('%s %s', (rule, text) => {
    expect(matchChain(rule, text, whole)).toBeUndefined();
  });

  test('the count of steps ends it too', () => {
    const tired = (): Match => ({ outcome: 'too-complex' });
    expect(matchChain('boolCommonExpr', long(['a eq 1']), tired)).toEqual({
      outcome: 'too-complex',
    });
  });
});
