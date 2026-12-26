import { describe, expect, test } from 'vitest';
import { check } from '../src/core/check.ts';
import { applyFix, mark, show } from './mark.ts';
import { errors, type Row, warnings } from './tables/mistakes.ts';

const table = (severity: 'error' | 'warning', rows: readonly Row[]) =>
  test.each(rows)('%s: %s', (marked, code, fixed) => {
    const { query } = mark(marked);
    const [first, ...others] = check(query).filter((finding) => finding.severity === severity);
    expect(others.filter((other) => other.code === code && code !== 'plus-as-space')).toEqual([]);
    expect(first).toMatchObject({ severity, code });
    if (first === undefined) return;
    expect(show(query, first)).toBe(marked);
    expect(applyFix(query, first)).toBe(fixed);
  });

describe('errors', () => {
  table('error', errors);
});
describe('warnings', () => {
  table('warning', warnings);
});

describe('what the messages say', () => {
  const says = (query: string) => check(query)[0]?.message ?? '';
  test.each([
    ['$filter=a > 1', ['">"', '"gt"']],
    ["$filter=Name like 'x%25'", ['contains(Name,']],
    ["$filter=Name eq 'O'Brien'", ["''"]],
    ["$filter=contains(Name,'x'", ['")"', 'character 17']],
    ['$filter=Name eq x y', ['"y"']],
    ["$filter=contans(Name,'x')", ['"contans"', '"contains"']],
    ['$filter=contains(Name)', ['contains', '2']],
    ['$top=ten', ['$top', 'whole number']],
    ['$count=yes', ['$count', 'true', 'false']],
    ['$foo=1', ['"$foo"']],
    ["$filter=Name eq 'A & B'", ['%26']],
  ])('%s', (query, words) => {
    for (const word of words) expect(says(query)).toContain(word);
  });

  test('point to the source when the rule is not in the grammar', () => {
    const source = (query: string) => check(query)[0]?.source ?? '';
    const url = 'https://docs.oasis-open.org/odata/odata/v4.01/os/part2-url-conventions/';
    expect(source("$filter=Name eq 'A & B'")).toContain(`${url}odata-v4.01-os-part2-url`);
    expect(source('$top=1&$top=2')).toContain(url);
    expect(source('filter=a eq 1')).toContain(url);
    expect(source("$filter=substringof('x',Name)")).toContain('new-in-odata');
  });

  test('show no more than a short piece of the query', () => {
    expect(says(`$filter=a ${'x'.repeat(5000)} 1`).length).toBeLessThan(300);
  });
});
