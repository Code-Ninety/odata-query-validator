import { describe, expect, test } from 'vitest';
import { check, MAX_LENGTH } from '../src/core/check.ts';
import { splitQuery } from '../src/core/pieces.ts';
import { right } from './tables/right.ts';

const parts = (query: string, options = {}) =>
  splitQuery(query, options).pieces.map(({ rule, name, text }) => [rule, name, text]);

describe('what the text is', () => {
  test.each([
    ['$top=1', [['queryOption', '$top', '$top=1']]],
    ['?$top=1', [['queryOption', '$top', '$top=1']]],
    [
      '@p=1&top=2&x=3',
      [
        ['queryOption', '@p', '@p=1'],
        ['queryOption', 'top', 'top=2'],
        ['queryOption', 'x', 'x=3'],
      ],
    ],
    ['Name eq 1', [['boolCommonExpr', '', 'Name eq 1']]],
    ['Customers', [['boolCommonExpr', '', 'Customers']]],
    ['Customers?', [['resourcePath', '', 'Customers']]],
    [
      'Customers?$top=1',
      [
        ['resourcePath', '', 'Customers'],
        ['queryOption', '$top', '$top=1'],
      ],
    ],
    ['/Customers', [['resourcePath', '', 'Customers']]],
    ['http://a/b/C', [['odataUri', '', 'http://a/b/C']]],
    [
      'HTTPS://a/b/C?$top=1',
      [
        ['odataUri', '', 'HTTPS://a/b/C'],
        ['queryOption', '$top', '$top=1'],
      ],
    ],
    // These paths have rules of their own for what may follow them.
    ['$metadata', [['odataRelativeUri', '', '$metadata']]],
    ['$entity?$id=A(1)&$select=b', [['odataRelativeUri', '', '$entity?$id=A(1)&$select=b']]],
  ])('%s', (query, expected) => {
    expect(parts(query)).toEqual(expected);
  });

  test('can be said', () => {
    expect(parts('Customers', { as: 'url' })).toEqual([['resourcePath', '', 'Customers']]);
    expect(parts('a=1', { as: 'options' })).toEqual([['queryOption', 'a', 'a=1']]);
    expect(parts('$top=1', { as: 'filter' })).toEqual([['boolCommonExpr', '', '$top=1']]);
  });
});

describe('places', () => {
  test('lead back to the query', () => {
    const query = "?$filter=N%61me eq 'ü b'&$top=1";
    const [filter, top] = splitQuery(query).pieces;
    expect(filter?.text).toBe("$filter=Name eq '%C3%BC%20b'");
    expect(filter?.places).toHaveLength((filter?.text.length ?? 0) + 1);
    const place = (part: string) => filter?.places[filter.text.indexOf(part)];
    expect(place('N')).toBe(query.indexOf('N'));
    expect(place('a')).toBe(query.indexOf('%61'));
    expect(place('me')).toBe(query.indexOf('me'));
    expect([place('%C3'), place('%BC')]).toEqual([query.indexOf('ü'), query.indexOf('ü')]);
    expect(place('b')).toBe(query.indexOf('b'));
    expect(filter?.places.at(-1)).toBe(query.indexOf('&'));
    expect(top?.places).toEqual(Array.from('$top=1 ', (_, n) => query.length - 6 + n));
  });
});

test.each(right)('right: %s', (query) => {
  expect(check(query)).toEqual([]);
});

describe('percent-encoded by a client', () => {
  const encoded = (query: string) =>
    query
      .split('&')
      .map((option) => {
        const equals = option.indexOf('=');
        const value = decodeURIComponent(option.slice(equals + 1));
        return `${encodeURIComponent(option.slice(0, equals))}=${encodeURIComponent(value)}`;
      })
      .join('&');

  test.each(right.filter((query) => query.startsWith('$') && query.includes('=')))(
    'stays right: %s',
    (query) => {
      expect(check(encoded(query))).toEqual([]);
    },
  );

  test.each([
    '%24skiptoken=a%20b%3D',
    'Customers?note=a%20b%C3%BC%2F&%24top=1',
    '%24format=application%2Fjson',
    '$filter=Items%2fany(i:i%2fName eq %27a%2Fb%27)',
    'filter=a%20eq%201&%24deltatoken=x%2Fy',
  ])('is right: %s', (query) => {
    expect(check(query).filter(({ code }) => code !== 'missing-dollar')).toEqual([]);
  });

  test('names keep their whole place', () => {
    const [finding] = check('$filter=a eq 1 %41ND b eq 2');
    expect(finding).toMatchObject({ code: 'lower-case', start: 15, end: 20 });
  });

  test('mistakes are found all the same', () => {
    expect(check('Customers?%24filter=Name%20=%205')).toMatchObject([
      { code: 'symbol-operator', start: 27, end: 28, fix: { text: 'eq' } },
    ]);
    expect(check('$filter=Name%20eqq%205')).toMatchObject([{ code: 'word-operator' }]);
    expect(check('$filter=tolower%28a%2cb%29 eq 1')).toMatchObject([
      { code: 'function-arguments', start: 19 },
    ]);
    expect(check('%24top=x')).toMatchObject([{ code: 'wrong-value', start: 7, end: 8 }]);
  });
});

describe('by the letter', () => {
  test.each([
    ["$filter=City eq 'New York'", 20],
    ["$filter= City eq 'x'", 8],
    ["$filter=City eq 'ü'", 17],
    ['$select=a, b', 10],
  ])('%s', (query, start) => {
    expect(check(query, { strict: true })).toMatchObject([{ severity: 'error', start }]);
  });

  test('a right query stays right', () => {
    expect(check("$filter=City eq 'New%20York'&$top=1", { strict: true })).toEqual([]);
  });
});

describe('without its "$" an option is judged like with it', () => {
  test.each([
    ["Customers?filter=Name = 'x'", 'symbol-operator'],
    ['skip=-1', 'wrong-value'],
    ['orderby=Name descendin', 'sort-direction'],
    ['Customers?select=a,', 'empty-item'],
    ['filter=Items/any(i:i/a eq 1 and i/b) and b eq 1)', 'extra-bracket'],
    [`filter=${Array(200).fill('a eq 1').join(' and ')} and b > 1`, 'symbol-operator'],
  ])('%s', (query, code) => {
    expect(check(query)).toMatchObject([
      { severity: 'warning', code: 'missing-dollar' },
      { severity: 'error', code },
    ]);
  });

  test('by the letter it is an option of the service', () => {
    expect(check('?skip=-1', { strict: true })).toMatchObject([{ code: 'missing-dollar' }]);
  });
});

test('no advice makes a path out of what is none', () => {
  const [finding] = check('sap-client,10&$top=1');
  expect(finding?.code).not.toBe('own-option');
});

describe('several mistakes', () => {
  test('each option is read on its own', () => {
    const found = check('$filter=a eq&$top=ten&$select=b&$skip=x');
    expect(found.filter(({ severity }) => severity === 'error').map(({ start }) => start)).toEqual([
      12, 18, 38,
    ]);
  });
});

describe('limits', () => {
  test('a query that is too long is refused', () => {
    expect(() => check('a'.repeat(MAX_LENGTH + 1))).toThrow(RangeError);
  });

  test('an empty query is unfinished', () => {
    expect(check('')).toMatchObject([{ severity: 'error', code: 'unfinished', start: 0, end: 0 }]);
    expect(check(' \n ')).toMatchObject([{ severity: 'error', code: 'unfinished' }]);
  });

  test('brackets nested too deep are an error, not a crash', () => {
    const query = `$filter=${'('.repeat(5000)}a${')'.repeat(5000)}`;
    expect(check(query)).toMatchObject([{ severity: 'error', code: 'too-deep' }]);
  });
});
