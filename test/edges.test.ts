import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { check, MAX_LENGTH, matchRule } from '../src/core/check.ts';
import { tooDeepAt } from '../src/core/depth.ts';
import { readMetadata } from '../src/core/metadata.ts';
import { splitQuery } from '../src/core/pieces.ts';
import { show } from './mark.ts';

const found = (query: string, options = {}) =>
  check(query, options).map((finding) => `${finding.code} ${show(query, finding)}`);
const texts = (query: string, options = {}) =>
  splitQuery(query, options).pieces.map(({ text }) => text);
const dataverse = readMetadata(readFileSync('test/metadata/dataverse.xml', 'utf8'));

describe('the limits of one call', () => {
  test('the longest query is read', () => {
    const query = `$filter=a eq '`.padEnd(MAX_LENGTH - 1, 'x').concat("'");
    expect(check(query)).toEqual([]);
  });

  test('100 findings at most', () => {
    const query = `$filter=a eq '${'+x'.repeat(150)}'`;
    expect(check(query)).toHaveLength(100);
  });

  test('a query that takes too many steps is not called right', () => {
    const findings = check(`$filter=a is${' '.repeat(65_000)}b`);
    expect(findings).toMatchObject([{ severity: 'error', code: 'too-complex', start: 0, end: 0 }]);
  }, 30_000);

  test('a bracket too many at the very start', () => {
    expect(check('('.repeat(101))).toMatchObject([{ code: 'too-deep', start: 100 }]);
    expect(check('-'.repeat(101), { as: 'filter' })).toMatchObject([{ code: 'too-deep' }]);
    expect(check('('.repeat(100)).map(({ code }) => code)).not.toContain('too-deep');
  });

  test('a set the description does not have is refused with words', () => {
    const asked = () => check('$top=1', { metadata: dataverse, from: 'nothing' });
    expect(asked).toThrow('The metadata has no entity set');
    expect(check('$top=1', { from: 'nothing' })).toEqual([]);
  });

  test('a rule without names, and one that does not exist', () => {
    expect(matchRule('ODATAIDENTIFIER', 'a').outcome).toBe('valid');
    expect(() => matchRule('nothing', 'a')).toThrow(RangeError);
  });
});

describe('what Power Automate fills in', () => {
  test('is an error only where it gets in the way', () => {
    expect(check("$filter=Name eq '@{body()}'")).toEqual([]);
    expect(found("$filter=a eq '1+@{body()}'")).toEqual(["raw-plus $filter=a eq '1«+»@{body()}'"]);
    expect(found("@{x()?['a']}")).toEqual(["placeholder «@{»x()?['a']}"]);
    // One answer, also where other warnings stand beside it.
    expect(found("$filter=a eq '+' and b eq '@{x()?['y']}'")).toHaveLength(1);
  });
});

describe('texts are evened out', () => {
  test.each([
    // JSON and phrases stand in double quotes: there only what is not ASCII is encoded.
    ['@p={"a b":"ü"}', '@p={"a b":"%C3%BC"}'],
    ['$search="a/b?" AND c', '$search="a/b?" AND c'],
    [`$filter=a eq 'say "x" y'`, "$filter=a eq 'say%20%22x%22%20y'"],
    [`@p=["it's"]&b=1`, `@p=["it's"]`],
    ["$filter=a eq 'x{y'", "$filter=a eq 'x%5By'"],
    ["$filter=a eq 'x%7ey%41'", "$filter=a eq 'x~yA'"],
    ["$filter=a%09eq%091 and %40p eq 'a%40b'", "$filter=a\teq\t1 and @p eq 'a%40b'"],
    ["$filter=a eq '\ud800'", "$filter=a eq '%EF%BF%BD'"],
    ["$filter=a eq '😀'", "$filter=a eq '%F0%9F%98%80'"],
    ['$filter=%C3%28 eq 1', '$filter=%C3%28 eq 1'],
    ['$filter=%E0%80%80 eq 1', '$filter=%E0%80%80 eq 1'],
    ['$filter=%E6%97%A5 eq %F0%9F%98%80', '$filter=日 eq 😀'],
    [
      "$filter=a eq geometry'SRID=0;Point(1 2)' and b eq 'c d'",
      "$filter=a eq geometry'SRID=0;Point(1 2)' and b eq 'c%20d'",
    ],
    ["$filter=ageo eq 'c d'", "$filter=ageo eq 'c%20d'"],
    ['?note=a%2Fb%3Dc', 'note=a%2Fb%3Dc'],
    ['%24skiptoken=a%2Fb', '$skiptoken=a%2Fb'],
    ["/Customers('a/b? c')", "Customers('a/b?%20c')"],
    ["https://h/x/Customers('a/b c')", "https://h/x/Customers('a/b%20c')"],
    ["$filter=a eq 'a/b?'", "$filter=a eq 'a%2Fb%3F'"],
    ["b eq 'skiptoken=' and a%2Fc eq 1", "b eq 'skiptoken=' and a/c eq 1"],
  ])('%s', (query, text) => {
    expect(texts(query)[0]).toBe(text);
  });

  test('not by the letter', () => {
    const query = "$filter=a%20eq%20'ü b'";
    expect(texts(query, { strict: true })).toEqual([query]);
  });
});

describe('a query is split', () => {
  test.each([
    ["Customers('a?b')?$top=1", ["Customers('a?b')", '$top=1']],
    ["Customers('a?$top=1", ["Customers('a", '$top=1']],
    ['Customers(a=[1,2])?$top=1&&$skip=2&', ['Customers(a=[1,2])', '$top=1', '$skip=2']],
    ["$filter=a eq 'x&$top=1&@p=2", ["$filter=a eq 'x", '$top=1', '@p=2']],
    ["$filter=a eq 'x&%24top=1", ["$filter=a eq 'x", '$top=1']],
    ['$filter=(a eq 1&$top=1', ['$filter=(a eq 1', '$top=1']],
    ['$expand=a($select=b&$top=1)&$skip=2', ['$expand=a($select=b&$top=1)', '$skip=2']],
    ["$expand=a($filter=b eq 'x&$top=1", ["$expand=a($filter=b eq 'x", '$top=1']],
    ['?', []],
    ['a&b?$top=1', ['a&b?$top=1']],
    ["/a('x&y')?$top=1", ["a('x&y')", '$top=1']],
    ['$filter=a eq 1 && b eq 2', ['$filter=a eq 1 && b eq 2']],
    ['@p={"a&b":[1]}&$top=1', ['@p={"a&b":[1]}', '$top=1']],
    [`@p=["it's&"]&$top=1`, [`@p=["it's&"]`, '$top=1']],
    ['?a=1)&b=2', ['a=1)', 'b=2']],
  ])('%s', (query, pieces) => {
    expect(texts(query)).toEqual(pieces);
  });
});

describe('names that look like options', () => {
  test.each([
    ['a=1&flag&$top=1', []],
    ['?flag&$top=1', []],
    ['flag&other=1', []],
    ['flag', []],
    ['?x=1&?$top=1', ['own-option ?x=1&«?$top»=1']],
    ['?x=1&?$foo=1', []],
    [
      "Customers('a+b')?$select=c&$filter=d eq 'e+f'",
      ["raw-plus Customers('a+b')?$select=c&$filter=d eq 'e«+»f'"],
    ],
    ["a eq 'b+c'", ["raw-plus a eq 'b«+»c'"]],
    ["$filter=a eq 'T10:00+01:00'", ["raw-plus $filter=a eq 'T10:00«+»01:00'"]],
    [
      "$filter=n eq '+' and a eq 2026-01-01T10:00:00.5+01:00",
      [
        "raw-plus $filter=n eq '«+»' and a eq 2026-01-01T10:00:00.5+01:00",
        "raw-plus $filter=n eq '+' and a eq 2026-01-01T10:00:00.5«+»01:00",
      ],
    ],
  ])('%s', (query, expected) => {
    expect(
      found(query, { as: query.includes('?$') || query.includes(' eq ') ? undefined : 'options' }),
    ).toEqual(expected);
  });
});

describe('options, their values and what parts them', () => {
  test.each([
    ['$expand=a($top=1;$skip=x)', 'wrong-value $expand=a($top=1;$skip=«x»)'],
    ['$expand=a($levels=0)', 'wrong-value $expand=a($levels=«0»)'],
    ['$index=x', 'wrong-value $index=«x»'],
    ['$top=1 ; $skip=2', 'option-separator $top=1« ; »$skip=2'],
    ['$expand=a($select=b , $top=1)', 'expand-separator $expand=a($select=b« , »$top=1)'],
    ['$foo', 'unknown-option «$foo»'],
    ['$top', 'unfinished $top«»'],
    ['$expand=a($top=)', 'syntax $expand=a($top=«)»'],
    ['$orderby=a down,b dsc', 'sort-direction $orderby=a «down»,b dsc'],
    ['$orderby=a eq', 'unfinished $orderby=a eq«»'],
    ['$filter=$top=5', 'syntax $filter=«$»top=5'],
    // The first mistake counts.
    ['$filter=a ! eq 1 $top=5', 'symbol-operator $filter=a «!» eq 1 $top=5'],
    ['$expand=a($select=b§;$foo=1)', 'syntax $expand=a($select=b«§»;$foo=1)'],
    ['$expand=a($select=b§;$top=x)', 'syntax $expand=a($select=b«§»;$top=x)'],
    ['$orderby=a§,b down', 'syntax $orderby=a«§»,b down'],
  ])('%s', (query, expected) => {
    const [first] = check(query).filter(({ severity }) => severity === 'error');
    expect(first && `${first.code} ${show(query, first)}`).toBe(expected);
  });

  test.each([
    ['$foo=1', 'OData has no option "$foo".'],
    ['$sort=a', 'OData has no option "$sort". Did you mean "$orderby"?'],
    ['$index=x', '$index takes a whole number.'],
    ['$expand=a($levels=x)', '$levels takes a whole number from 1, or max.'],
    ['$orderby=a down', 'Behind the field stands "asc" or "desc", or a comma and the next field.'],
    [
      '$orderby=a dsc',
      'Behind the field stands "asc" or "desc", or a comma and the next field. Write "desc".',
    ],
    ['$top=1;$skip=2', 'The options of a query are parted by "&".'],
    ['Customers$top=1', 'A path is parted from its options by "?".'],
    ['a eq 1 $top=1', 'The options of a query are parted by "&".'],
  ])('%s: %s', (query, words) => {
    expect(check(query)[0]?.message).toBe(words);
  });

  test('the page of the rule goes along', () => {
    expect(check('$top=1;$skip=2')[0]?.source).toContain('part2-url-conventions');
    expect(check('$foo=1')[0]).not.toHaveProperty('fix');
  });
});

describe('how deep brackets and signs stand inside each other', () => {
  test.each([
    ['('.repeat(100), -1],
    ['('.repeat(101), 100],
    ['['.repeat(101), 100],
    ['not '.repeat(100), -1],
    ['not '.repeat(101), 400],
    ['- '.repeat(101), 200],
    // Signs in front of an open bracket count as long as it is open.
    ['(-'.repeat(50), -1],
    ['(-'.repeat(51), 100],
    [`${'- - ('.repeat(33)}(`, -1],
    [`${'- - ('.repeat(33)}((`, 166],
    // What is closed, or done with, does not.
    ['(- -(a)) and [a] '.repeat(200), -1],
    ['-a eq not b '.repeat(200), -1],
    [')'.repeat(200), -1],
    ['- (a) '.repeat(200) + '('.repeat(100), -1],
    ['- (a)'.repeat(200) + '('.repeat(101), 1100],
    // Texts hold no brackets, and a number may begin with a sign.
    [`'${'('.repeat(200)}'`, -1],
    [`"${'('.repeat(200)}"`, -1],
    ['-1 '.repeat(200), -1],
    ['nota '.repeat(200), -1],
  ])('%s', (query, place) => {
    expect(tooDeepAt(query)).toBe(place);
  });
});
