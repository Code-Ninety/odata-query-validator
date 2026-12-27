import { describe, expect, test } from 'vitest';
import { check } from '../src/core/check.ts';
import { splitQuery } from '../src/core/pieces.ts';
import { applyFix, show } from './mark.ts';

const found = (query: string) =>
  check(query).map((one) => [one.code, show(query, one), applyFix(query, one)]);

describe('blanks and line breaks that the grammar does not want', () => {
  test.each([
    ['$filter=a eq 1«\n  »and b eq 2', 'line-break', '$filter=a eq 1 and b eq 2'],
    ['$filter=a eq 1 and« \r\n»b eq 2', 'line-break', '$filter=a eq 1 and b eq 2'],
    ['$filter=(«\n  »a eq 1)', 'line-break', '$filter=(a eq 1)'],
    ['$filter=(a eq 1«\n»)', 'line-break', '$filter=(a eq 1)'],
    ["$filter=contains(a,«\n»'x')", 'line-break', "$filter=contains(a,'x')"],
    ['$filter=(a eq 1)«\n»and b eq 2', 'line-break', '$filter=(a eq 1) and b eq 2'],
    ['$filter=a/«\n»b eq 2', 'line-break', '$filter=a/b eq 2'],
    ['$filter=a eq 1«\n»', 'line-break', '$filter=a eq 1'],
    ['$select=a,«  »b', 'extra-space', '$select=a,b'],
    ['$select=a«\t »,b', 'extra-space', '$select=a,b'],
    ['$filter=a/« »b eq 2', 'extra-space', '$filter=a/b eq 2'],
  ])('%s', (marked, code, fixed) => {
    expect(found(marked.replace(/[«»]/g, ''))).toEqual([[code, marked, fixed]]);
  });

  test('the words say what to write', () => {
    const [two] = check('$filter=a eq 1\nand b eq 2');
    expect(two?.message).toBe('The OData grammar has no line breaks. Write one blank.');
    const [none] = check('$select=a,\nb, c');
    expect(none?.message).toBe('The OData grammar has no line breaks. Take it out.');
    expect(check('$select=a,\nb, c')[1]?.message).toBe(
      'OData does not expect a blank here. Take it out.',
    );
  });

  test('what comes behind them keeps its place', () => {
    const query = '$filter=a eq\n  1 and (  b > 2 )';
    const [piece] = splitQuery(query).pieces;
    expect(piece?.text).toBe('$filter=a eq 1 and (  b > 2 )');
    expect(piece?.places[piece.text.indexOf('1')]).toBe(query.indexOf('1'));
    expect(piece?.ends[piece.text.indexOf('eq') + 2]).toBe(query.indexOf('1'));
    expect(piece?.ends).toHaveLength(piece?.text.length ?? 0);
    expect(piece?.places).toHaveLength((piece?.text.length ?? 0) + 1);
    const last = check('$select=a,  b,\tc!')
      .filter(({ severity }) => severity === 'error')
      .map((one) => show('$select=a,  b,\tc!', one));
    expect(last).toEqual(['$select=a,  b,\tc«!»']);
  });

  test('two words are not run into one', () => {
    expect(found('$filter=First Name eq 1')).toEqual([
      ['syntax', '$filter=First «Name» eq 1', null],
    ]);
    expect(found('$select=a b')).toEqual([['syntax', '$select=a« »b', null]]);
  });

  test('up to a hundred are named', () => {
    const query = (count: number) => `$select=${'a, '.repeat(count)}b`;
    expect(check(query(100))).toHaveLength(100);
    expect(check(query(101))).toMatchObject([{ code: 'too-complex' }]);
  });
});
