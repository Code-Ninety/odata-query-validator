import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { matchRule } from '../src/core/check.ts';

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
