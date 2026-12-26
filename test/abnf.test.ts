import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { compileGrammar } from '../src/core/abnf.ts';
import { GRAMMAR_TEXTS } from '../src/core/grammar-text.ts';
import { match } from '../src/core/match.ts';

const at = (grammar: string, rule: string, text: string) => {
  const result = match(compileGrammar([grammar]), rule, text);
  return result.outcome === 'invalid' ? result.at : result.outcome;
};

describe('the notation', () => {
  test.each([
    ['a literal ignores case', 'r = "ab"', 'aB', 'valid'],
    ['%i says the same', 'r = %i"ab"', 'aB', 'valid'],
    ['%s does not ignore case', 'r = %s"ab"', 'aB', 0],
    ['a literal counts as a whole', 'r = "ab"', 'ax', 0],
    ['the end comes too early', 'r = "a" "b"', 'a', 1],
    ['text is left over', 'r = "a"', 'ab', 1],
    ['hexadecimal', 'r = %x41', 'A', 'valid'],
    ['a value has a case', 'r = %x41', 'a', 0],
    ['a range', 'r = %x30-39', '7', 'valid'],
    ['outside of a range', 'r = %x30-39', 'a', 0],
    ['a chain of values', 'r = %d13.10', '\r\n', 'valid'],
    ['binary', 'r = %b1000001', 'A', 'valid'],
    ['a character of two units', 'r = %x1F600 "a"', '😀b', 2],
    ['an alternative', 'r = "a" / "b"', 'b', 'valid'],
    ['a sequence binds tighter than an alternative', 'r = "a" "b" / "c"', 'c', 'valid'],
    ['a group', 'r = "a" ( "b" / "c" )', 'ac', 'valid'],
    ['an optional part', 'r = "a" [ "b" ] "c"', 'ac', 'valid'],
    ['any number', 'r = *"a"', 'aaaa', 'valid'],
    ['none of any number', 'r = *"a"', '', 'valid'],
    ['at least one', 'r = 1*"a"', '', 0],
    ['at most two', 'r = *2"a"', 'aaa', 2],
    ['two to three', 'r = 2*3"a"', 'a', 1],
    ['exactly two', 'r = 2"a"', 'aa', 'valid'],
    ['exactly two, not three', 'r = 2"a"', 'aaa', 2],
    ['a comment', 'r = "a" ; "b"\n    "c"', 'ac', 'valid'],
    ['a semicolon in a literal is no comment', 'r = ";" "a"', ';a', 'valid'],
    ['rule names ignore case', 'r = Digit\nDIGIT = "1"', '1', 'valid'],
    ['more alternatives later', 'r = "a"\nr =/ "b"', 'b', 'valid'],
    ['Windows line ends', 'r = "a"\r\n  / s\r\ns = "b"\r\n', 'b', 'valid'],
    ['a core rule of RFC 5234', 'r = ALPHA DIGIT', 'x1', 'valid'],
  ])('%s', (_, grammar, text, expected) => {
    expect(at(grammar, 'r', text)).toBe(expected);
  });

  test('every way to read a text counts, not only the first', () => {
    expect(at('r = ( "a" / "ab" ) "c"', 'r', 'abc')).toBe('valid');
    expect(at('r = *"a" "a"', 'r', 'aaa')).toBe('valid');
  });

  test('a rule may begin with itself, or with nothing', () => {
    expect(at('r = r "a" / "a"', 'r', 'aaa')).toBe('valid');
    expect(at('r = *s "b"\ns = *"a"', 'r', 'aab')).toBe('valid');
    expect(at('r = *( [ "a" ] )', 'r', 'b')).toBe(0);
  });

  test('a later text adds to an earlier one', () => {
    const grammar = compileGrammar(['r = "a"', 'r =/ s\ns = "b"']);
    expect(match(grammar, 'R', 'b')).toEqual({ outcome: 'valid' });
    expect([...grammar.rules]).toEqual(expect.arrayContaining(['r', 's']));
  });

  test.each([
    ['r = "a', /r/],
    ['r = ( "a"', /r/],
    ['r = ', /r/],
    ['r = missing', /missing/],
    ['= "a"', /./],
    ['r = 3*2"a"', /r/],
  ])('refuses a broken grammar: %s', (text, words) => {
    expect(() => compileGrammar([text])).toThrow(SyntaxError);
    expect(() => compileGrammar([text])).toThrow(words);
  });
});

describe('the match', () => {
  const grammar = compileGrammar(['r = name "=" value\nname = 1*ALPHA\nvalue = 1*DIGIT / "null"']);

  test('names what was expected', () => {
    const result = match(grammar, 'r', 'a=x');
    expect(result).toMatchObject({ outcome: 'invalid', at: 2 });
    expect(result).toHaveProperty('expected', expect.arrayContaining(['digit', '"null"']));
    expect(match(grammar, 'r', 'a')).toHaveProperty('expected', expect.arrayContaining(['"="']));
  });

  test('takes only the names it is given', () => {
    const names = { NAME: ['a', 'bc'], value: [] };
    expect(match(grammar, 'r', 'bc=1', { names: { name: ['a', 'bc'] } }).outcome).toBe('valid');
    // The characters were read before the name was refused, so the place is behind them.
    expect(match(grammar, 'r', 'bx=1', { names })).toMatchObject({ outcome: 'invalid', at: 2 });
    expect(match(grammar, 'r', 'a=1', { names })).toMatchObject({ outcome: 'invalid', at: 3 });
  });

  test('an empty match is not held against the names, as in the official tool', () => {
    const empty = compileGrammar(['r = "/" part\npart = *ALPHA']);
    expect(match(empty, 'r', '/', { names: { part: [] } }).outcome).toBe('valid');
    expect(match(empty, 'r', '/a', { names: { part: [] } }).outcome).toBe('invalid');
  });

  test('knows its rules', () => {
    expect(() => match(grammar, 'nothing', '')).toThrow(RangeError);
    expect(() => match(grammar, 'constructor', '')).toThrow(RangeError);
  });

  test('stops at the steps it is allowed', () => {
    expect(match(grammar, 'r', `${'a'.repeat(1000)}=1`, { maxSteps: 100 })).toEqual({
      outcome: 'too-complex',
    });
  });
});

test('the grammar in the package says the same as the official files', () => {
  const files = ['odata-abnf-construction-rules', 'odata-aggregation-abnf', 'odata-temporal-abnf'];
  const words = (text: string) =>
    text
      .replace(/("[^"]*")|;[^\n]*/g, (_, literal: string | undefined) => literal ?? '')
      .split(/\s+/);
  expect(GRAMMAR_TEXTS.map((text) => words(text).filter(Boolean))).toEqual(
    files.map((name) => words(readFileSync(`grammar/${name}.txt`, 'utf8')).filter(Boolean)),
  );
});
