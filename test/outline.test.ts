import { describe, expect, test } from 'vitest';
import { check } from '../src/core/check.ts';
import { type Expression, type Item, outline } from '../src/core/outline.ts';
import { splitQuery } from '../src/core/pieces.ts';
import { applyFix, mark, show } from './mark.ts';
import { caseWarnings } from './tables/mistakes.ts';
import { right } from './tables/right.ts';

const read = (query: string) => {
  const [piece] = splitQuery(query).pieces;
  if (piece === undefined) throw new Error('no piece');
  return outline(piece);
};

/** Writes the tree with a bracket around every operation. */
function draw(expression: Expression): string {
  switch (expression.kind) {
    case 'literal':
      return `${expression.type}:${expression.text}`;
    case 'path': {
      const path = expression.names.map(({ text }) => text).join('/');
      const { lambda } = expression;
      if (lambda === undefined) return path;
      const body =
        lambda.body === undefined ? '' : `${lambda.variable?.text}: ${draw(lambda.body)}`;
      return `${path}/${lambda.operator.text}(${body})`;
    }
    case 'call':
      return `${expression.name.text}(${expression.arguments.map(draw).join(', ')})`;
    case 'binary':
      return `(${draw(expression.left)} ${expression.operator.text} ${draw(expression.right)})`;
    case 'unary':
      return `(${expression.operator.text} ${draw(expression.operand)})`;
    case 'list':
      return `[${expression.items.map(draw).join(', ')}]`;
  }
}
const drawFilter = (text: string) => read(`$filter=${text}`).expressions.map(draw).join(' | ');

// The order of the operators: OData 4.01, part 2, 5.1.1.17.
describe('expressions', () => {
  test.each([
    ['a eq 1', '(a eq number:1)'],
    ['a eq 1 or b eq 2 and c eq 3', '((a eq number:1) or ((b eq number:2) and (c eq number:3)))'],
    ['a eq 1 and b eq 2 or c eq 3', '(((a eq number:1) and (b eq number:2)) or (c eq number:3))'],
    ['(a eq 1 or b eq 2) and c', '(((a eq number:1) or (b eq number:2)) and c)'],
    ['a or b or c', '((a or b) or c)'],
    ['a add b mul c gt 5', '((a add (b mul c)) gt number:5)'],
    ['a sub b sub c gt 5', '(((a sub b) sub c) gt number:5)'],
    ['a gt 1 eq true', '((a gt number:1) eq boolean:true)'],
    ['not a and b', '((not a) and b)'],
    ['not (a eq 1)', '(not (a eq number:1))'],
    ['-a lt 5', '((- a) lt number:5)'],
    ['a lt -5', '(a lt number:-5)'],
    ["contains(tolower(Name),'x')", "contains(tolower(Name), text:'x')"],
    ["substring(a,1,2) eq 'O''B'", "(substring(a, number:1, number:2) eq text:'O''B')"],
    ['a in (1, 2)', '(a in [number:1, number:2])'],
    ['a/b/c eq null', '(a/b/c eq null:null)'],
    ['$it/a eq @p1', '($it/a eq @p1)'],
    ['Items/$count gt 3', '(Items/$count gt number:3)'],
    ['Items/any(i:i/Q gt 5 or i/R)', 'Items/any(i: ((i/Q gt number:5) or i/R))'],
    ['a/Items/all(i:i/Parts/any())', 'a/Items/all(i: i/Parts/any())'],
    ["X.Y.In(PropertyName='a',PropertyValues=['b','c'])", "X.Y.In(text:'a', [text:'b', text:'c'])"],
    ['now() gt a', '(now() gt a)'],
    ['nullable eq trueName', '(nullable eq trueName)'],
    ['a ne 1 and b ge 2 and c le 3', '(((a ne number:1) and (b ge number:2)) and (c le number:3))'],
    ['a sub b divby 2 mod 3 lt 1', '((a sub ((b divby number:2) mod number:3)) lt number:1)'],
    ["a has N.C'R' or b", "((a has other:N.C'R') or b)"],
    ['-a mul 2 lt 1', '(((- a) mul number:2) lt number:1)'],
    ['not not a eq 1', '((not (not a)) eq number:1)'],
    ['- -a gt 1', '((- (- a)) gt number:1)'],
    ['a in b', '(a in b)'],
    ['a in (b) and (c) eq 1', '((a in [b]) and (c eq number:1))'],
    ['a eq (b)', '(a eq b)'],
    ['$root/cs(1)/name eq name', '($root/cs/name eq name)'],
    ['Items/$count($filter=a eq 1) gt 1', '(Items/$count gt number:1)'],
    ['Items(1)/name eq 1', '(Items(number:1) eq number:1)'],
    ['any eq all', '(any eq all)'],
    ['a eq [1,{"b":2,"c":[3]}] and d', '((a eq [number:1, [number:2, [number:3]]]) and d)'],
    ["contains%28a,'b'%29 and c", "(contains(a, text:'b') and c)"],
    ['inf/a eq true/b', '(inf/a eq true/b)'],
  ])('%s', (text, expected) => {
    expect(drawFilter(text)).toBe(expected);
  });

  test.each([
    ['null', 'null'],
    ['true', 'boolean'],
    ['1.5e3', 'number'],
    ['INF', 'number'],
    ["'x'", 'text'],
    ['3fa85f64-5717-4562-b3fc-2c963f66afa6', 'guid'],
    ['2026-01-31', 'date'],
    ['2026-01-31T10:00:00Z', 'date-time'],
    ['10:00:00', 'time'],
    ["duration'P1D'", 'duration'],
    ["X.Color'Red'", 'other'],
  ])('%s is a literal: %s', (text, type) => {
    expect(read(`$filter=${text}`).expressions).toMatchObject([{ kind: 'literal', type }]);
  });
});

describe('places', () => {
  test('are places in the query', () => {
    const query = "$filter=Größe eq 'ä' and contains(b,'c')";
    const [and] = read(query).expressions;
    if (and?.kind !== 'binary' || and.left.kind !== 'binary') throw new Error('wrong tree');
    const cut = ({ start, end }: { start: number; end: number }) => query.slice(start, end);
    expect(cut(and)).toBe(query.slice(8));
    expect(cut(and.operator)).toBe('and');
    expect(cut(and.left)).toBe("Größe eq 'ä'");
    expect(cut(and.left.left)).toBe('Größe');
    expect(cut(and.left.right)).toBe("'ä'");
    expect(and.right).toMatchObject({ kind: 'call', name: { text: 'contains' } });
  });
});

describe('options', () => {
  const drawItem = ({ names, options }: Item): string =>
    names.map(({ text }) => text).join('/') +
    (options.length === 0
      ? ''
      : `(${options
          .map((option) =>
            [
              option.name.text,
              ...option.items.map(drawItem),
              ...option.expressions.map(draw),
              ...(option.items.length + option.expressions.length === 0 ? [option.value] : []),
            ].join(' '),
          )
          .join('; ')})`);

  test('$select and $expand', () => {
    expect(read('$select=a,b/c,*').items.map(drawItem)).toEqual(['a', 'b/c', '*']);
    expect(
      read(
        '$expand=Lines($select=No;$filter=Qty gt 5;$top=3;$expand=Item),Customer/$ref',
      ).items.map(drawItem),
    ).toEqual([
      'Lines($select No; $filter (Qty gt number:5); $top 3; $expand Item)',
      'Customer/$ref',
    ]);
  });

  test('$orderby holds one expression for each item', () => {
    expect(read('$orderby=a desc,length(b) asc,c/d').expressions.map(draw)).toEqual([
      'a',
      'length(b)',
      'c/d',
    ]);
  });

  test('$compute and $apply make names', () => {
    const names = (query: string) => read(query).aliases.map(({ text }) => text);
    expect(names('$compute=a mul b as c,d as e')).toEqual(['c', 'e']);
    expect(names('$apply=groupby((x),aggregate($count as n,y with sum as total))')).toEqual([
      'n',
      'total',
    ]);
  });

  test('$apply inside $expand ends at its semicolon', () => {
    const [item, next] = read(
      '$expand=a($apply=groupby((b),aggregate(c with sum as d));$select=e;$filter=(f)),g',
    ).items;
    expect(item?.options.map(({ name, value }) => `${name.text}|${value}`)).toEqual([
      '$apply|groupby((b),aggregate(c with sum as d))',
      '$select|e',
      '$filter|(f)',
    ]);
    expect(item?.options[0]?.aliases.map(({ text }) => text)).toEqual(['d']);
    expect(next?.names.map(({ text }) => text)).toEqual(['g']);
  });

  test('others keep their value', () => {
    expect(read('$top=5')).toMatchObject({ name: { text: '$top' }, value: '5', expressions: [] });
  });
});

test.each(right)('reads every right query: %s', (query) => {
  for (const piece of splitQuery(query).pieces) {
    if (piece.rule === 'queryOption' || piece.rule === 'boolCommonExpr') {
      expect(() => outline(piece)).not.toThrow();
    }
  }
});

test.each(caseWarnings)('%s: %s', (marked, code, fixed) => {
  const { query } = mark(marked);
  const [found, ...others] = check(query);
  expect(others).toEqual([]);
  expect(found).toMatchObject({ severity: 'warning', code });
  if (found === undefined) return;
  expect(show(query, found)).toBe(marked);
  expect(applyFix(query, found)).toBe(fixed);
});
