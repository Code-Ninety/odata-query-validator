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
    ['$filter=Name eq x y', ['an operator such as eq']],
    ['$filter=', ['Expected: a value or a name.']],
    ['$filter=Name eq  ', ['Expected: a value or a name.']],
    ['$select=', ['a name']],
    ["$filter=a eq geometry'SRID=0;Point([1 2)'", ['Expected: a number.']],
    ["$filter=Name eq 'x' and", ['behind "and"']],
    ['$filter=Name eq 5;', ['Expected: a blank or the end.']],
    ['$expand=Lines(x)', ['an option such as $filter']],
    ['$select=a b', ['Expected: "/", ",", "(" or the end.']],
    ["$filter=Name startswith 'S'", ["startswith(Name,'S')"]],
    ['$filter=a between 1 and 5', ['a ge', 'le']],
    ['$filter=(a eq 1]', ['character 9', '")"']],
  ])('%s', (query, words) => {
    for (const word of words) expect(says(query)).toContain(word);
  });

  test('no message speaks of characters it does not name', () => {
    for (const [marked] of errors)
      expect(says(mark(marked).query)).not.toContain('another character');
  });

  test('nor for a search', () => {
    expect(says('$search=a}')).not.toContain('another character');
  });

  test('two texts with an apostrophe in each are mended one by one', () => {
    const [first] = check("$filter=a eq 'O'Brien' or a eq 'D'Arc'");
    expect(first?.fix).toEqual({ start: 15, end: 16, text: "''" });
  });

  test('no message blames "=" behind the name of an option', () => {
    expect(says('$expand=Lines($top=x)')).toBe('$top takes a whole number, 0 or more.');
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
