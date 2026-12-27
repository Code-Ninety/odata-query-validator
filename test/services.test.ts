import { describe, expect, test } from 'vitest';
import { check } from '../src/core/check.ts';
import { SERVICES } from '../src/core/services.ts';
import { mark, show } from './mark.ts';
import { refused, sources, taken } from './tables/services.ts';

describe.each(SERVICES)('%s', (service) => {
  test.each(refused[service])('%s: %s, %s', (marked, severity, code) => {
    const { query } = mark(marked);
    const [found, ...others] = check(query, { service });
    expect(others).toEqual([]);
    expect(found).toMatchObject({ severity, code, source: sources[code] });
    if (found !== undefined) expect(show(query, found)).toBe(marked);
    // The same query is right by the standard; only the case of an option's name is a warning there.
    const byTheStandard = check(query).map((finding) => finding.code);
    expect(byTheStandard).toEqual(code === 'dataverse-option-case' ? ['lower-case'] : []);
  });

  test.each(taken[service])('takes %s', (query) => {
    expect(check(query, { service })).toEqual([]);
  });

  test('a mistake in the grammar is reported once', () => {
    expect(check('$filter=a > 1', { service }).map(({ code }) => code)).toEqual([
      'symbol-operator',
    ]);
  });
});

describe('the numbers Dataverse documents', () => {
  const conditions = (n: number) => `$filter=${Array(n).fill('a eq 1').join(' and ')}`;
  const codes = (query: string) => check(query, { service: 'dataverse' }).map(({ code }) => code);

  test('500 conditions', () => {
    expect(codes(conditions(500))).toEqual([]);
    expect(codes(conditions(501))).toEqual(['dataverse-conditions']);
  });

  test('15 $expand options', () => {
    const expand = (n: number) =>
      `$expand=${Array.from({ length: n }, (_, i) => `n${i}`).join(',')}`;
    expect(codes(expand(15))).toEqual([]);
    expect(codes(expand(16))).toEqual(['dataverse-expand-count']);
  });

  test('32,768 characters', () => {
    const query = (length: number) => `$filter=a eq '`.padEnd(length - 1, 'x').concat("'");
    expect(codes(query(32_768))).toEqual([]);
    expect(codes(query(32_769))).toEqual(['dataverse-url-length']);
  });
});

test('messages name the service and what to write instead', () => {
  const [or] = check("$filter=City eq 'x' or Name eq 'y'", { service: 'business-central' });
  expect(or?.message).toContain('Business Central');
  const [days] = check('$filter=LastXDays(PropertyValue=7)', { service: 'dataverse' });
  expect(days?.message).toContain('Microsoft.Dynamics.CRM.LastXDays');
  expect(days?.fix?.text).toBe('Microsoft.Dynamics.CRM.LastXDays');
});

describe('rules looked at from the side', () => {
  const found = (query: string, service: 'business-central' | 'dataverse') =>
    check(query, { service }).map((one) => `${one.code} ${show(query, one)}`);

  test.each([
    // The first "or" of two fields from the left, and the innermost.
    [
      'a eq 1 or b eq 2 or (c eq 3 or d eq 4)',
      ['bc-or-fields a eq 1 «or» b eq 2 or (c eq 3 or d eq 4)'],
    ],
    [
      '(a eq 1 or a eq 2) or (b eq 1 or b eq 2)',
      ['bc-or-fields (a eq 1 or a eq 2) «or» (b eq 1 or b eq 2)'],
    ],
    ['a eq 1 or 1 eq 1', []],
    ['$it eq null or a eq 1', []],
    [
      '$filter=a eq 1 or b eq 2&$expand=c($filter=d eq 1 or e eq 2)',
      [
        'bc-or-fields $filter=a eq 1 «or» b eq 2&$expand=c($filter=d eq 1 or e eq 2)',
        'bc-or-fields $filter=a eq 1 or b eq 2&$expand=c($filter=d eq 1 «or» e eq 2)',
      ],
    ],
    ['$filter=a in (1)&$schemaversion=2.0', ['bc-in $filter=a «in» (1)&$schemaversion=2.0']],
    ['$filter=a in (1)&$schemaversion=1.9', ['bc-in $filter=a «in» (1)&$schemaversion=1.9']],
    ['$filter=a in (1)&$schemaversion=3.0', []],
    ['$filter=a in (1)&$schemaversion=*', ['bc-in $filter=a «in» (1)&$schemaversion=*']],
  ])('Business Central: %s', (query, expected) => {
    expect(found(query, 'business-central')).toEqual(expected);
  });

  test.each([
    ['$filter=startswith(name,@p)&@p=1', []],
    ["$filter=startswith('%25x',name)", []],
    ['$compute=a mul 2 as n&$orderby=n', ['dataverse-compute «$compute»=a mul 2 as n&$orderby=n']],
    ['$apply=aggregate(a with sum as n)&$orderby=m,tolower(n)&$filter=n gt 1', []],
    ['$filter=contact/any(c:c/a/any(d:d/b eq 1))', []],
  ])('Dataverse: %s', (query, expected) => {
    expect(found(query, 'dataverse')).toEqual(expected);
  });

  test('conditions of every kind and place are counted together', () => {
    const chain = (word: string, count: number) => Array(count).fill('a eq 1').join(` ${word} `);
    const query = `$filter=${chain('or', 250)}&$expand=b($filter=${chain('and', 251)})`;
    const [finding] = check(query, { service: 'dataverse' });
    expect(finding?.code).toBe('dataverse-conditions');
    expect(query.slice(finding?.start)).toBe('and a eq 1)');
  });

  test('$expand is counted in the order of the query, those inside others too', () => {
    const inner = Array.from({ length: 10 }, (_, i) => `b${i}`).join(',');
    const query = `$expand=a($expand=${inner}),c,d,e,f,g`;
    expect(found(query, 'dataverse')).toEqual([
      `dataverse-expand-count $expand=a($expand=${inner}),c,d,e,f,«g»`,
    ]);
  });

  test('the words for the case of an option', () => {
    const [finding] = check('$SELECT=a', { service: 'dataverse' });
    expect(finding?.message).toBe('Dataverse wants the names of options in lower case: $select.');
  });
});
