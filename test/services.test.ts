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
