import { describe, expect, test } from 'vitest';
import { nearest } from '../src/core/suggest.ts';
import { listed, quoted, wordAt } from '../src/core/words.ts';

describe('what could have stood there', () => {
  test.each([
    [['digit'], 'a digit'],
    [['"2"', '"1"', '"0"'], 'a digit'],
    [['hexdig'], 'a hexadecimal digit'],
    [['alpha', '"_"', 'identifierleadingcharacter'], 'a name'],
    [['alpha', '"_"', 'digit', '"."'], 'a letter, "_", a digit or "."'],
    [['"%2C"', '","', 'digit', 'alpha', '"A"', 'end'], '"," or the end'],
    [['sp', 'htab', '"%20"'], 'a blank'],
    [['dquote', '"%22"'], `'"'`],
    [['somerule'], 'another character'],
    [['"$it"', '"not"', '"("', '"0"', 'alpha', 'sp', '"x y"'], 'a value or a name or "x y"'],
    [['"$filter"', '"$top"', '"top"', '"@"', '")"'], 'an option such as $filter or ")"'],
    [['"and"', '"eq"', 'sp', '")"', 'end'], 'an operator such as eq or and, ")" or the end'],
    [['"INF"', '"-INF"', '"NaN"', '"-"', 'digit', '"("'], 'a number or "("'],
    [['"a1"', '"b1"', '"c1"', '"d1"', '"e1"', '"f1"'], '"a1", "b1", "c1", "d1" or "e1"'],
    [['"a1"', '"b1"', '"c1"', '"d1"', '"e1"', 'end'], '"a1", "b1", "c1", "d1" or the end'],
    [['end'], 'the end'],
    [[], ''],
  ])('%j', (expected, words) => {
    expect(listed(expected)).toBe(words);
  });
});

test('a piece of the query is cut and cannot move the cursor', () => {
  expect(quoted('a\u202eb\n')).toBe('"a·b·"');
  expect(quoted('x'.repeat(40))).toBe(`"${'x'.repeat(40)}"`);
  expect(quoted('x'.repeat(41))).toBe(`"${'x'.repeat(40)}..."`);
  expect([wordAt('a bcd e', 2), wordAt('a ,b', 2), wordAt('a', 1)]).toEqual(['bcd', ',', '']);
});

describe('the nearest name', () => {
  const names = ['number', 'displayName', 'eq', 'Id'];
  test.each([
    ['number', 'number'],
    ['nubmer', 'number'],
    ['numbe', 'number'],
    ['numberss', 'number'],
    ['umbr', undefined],
    ['nmbr', undefined],
    ['xnumberx', 'number'],
    ['DISPLAYNAME', 'displayName'],
    ['isplayNam', 'displayName'],
    ['playName', undefined],
    ['displayNamexyz', undefined],
    ['id', 'Id'],
    ['ix', undefined],
    ['eqq', 'eq'],
    ['', undefined],
    ['q'.repeat(129), undefined],
  ])('%s: %s', (word, name) => {
    expect(nearest(word, names)).toBe(name);
  });

  test('the first of two that are as near, and a known habit before both', () => {
    expect(nearest('abcd', ['abcx', 'abcy'])).toBe('abcx');
    expect(nearest('abcde', ['abxxe', 'abcdx'])).toBe('abcdx');
    expect(nearest('lower', ['flower', 'tolower'])).toBe('tolower');
    expect(nearest('limit', ['limits'])).toBe('limits');
    expect(nearest('n'.repeat(128), ['n'.repeat(127)])).toBe('n'.repeat(127));
  });
});
