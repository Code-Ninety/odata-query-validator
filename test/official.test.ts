import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { check, matchRule } from '../src/core/check.ts';

interface Suite {
  file: string;
  names: Record<string, string[]>;
  cases: { name: string; rule: string; input: string; failAt: number | null }[];
}
const { suites } = JSON.parse(readFileSync('test/official/cases.json', 'utf8')) as {
  suites: Suite[];
};

// Each case of the OASIS committee: right, or wrong at exactly this character.
describe.each(suites)('$file', ({ names, cases }) => {
  test.each(cases)('$rule: $name', ({ rule, input, failAt }) => {
    const result = matchRule(rule, input, names);
    expect(result.outcome === 'invalid' ? result.at : result.outcome).toBe(failAt ?? 'valid');
  });
});

/** Rules that a user can hand to `check` as they stand. */
const WHOLE = new Map([
  ['queryOptions', 'options'],
  ['filter', 'options'],
  ['expand', 'options'],
  ['orderby', 'options'],
  ['boolCommonExpr', 'filter'],
  ['odataUri', 'url'],
  ['resourcePath', 'url'],
] as const);

describe('check finds nothing wrong in what the committee calls right', () => {
  const taken = suites.flatMap(({ cases }) => cases).filter(({ failAt }) => failAt === null);
  const kindOf = (rule: string) => [...WHOLE].find(([known]) => known === rule)?.[1];

  test.each(taken.filter(({ rule }) => kindOf(rule) !== undefined))(
    '$rule: $name',
    ({ rule, input }) => {
      const query = rule === 'resourcePath' ? `/${input}` : input;
      const wrong = check(query, { as: kindOf(rule) }).filter(
        ({ severity }) => severity === 'error',
      );
      // The standard wants each option once; the grammar cannot say so.
      expect(wrong.filter(({ code }) => code !== 'repeated-option')).toEqual([]);
    },
  );
});
