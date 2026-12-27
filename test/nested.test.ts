import { expect, test } from 'vitest';
import { contextOf } from '../src/core/context.ts';
import { innerOptions } from '../src/core/nested.ts';
import { splitQuery } from '../src/core/pieces.ts';
import { withReading } from '../src/core/reading.ts';

const inner = (query: string) =>
  withReading(false, () => {
    const [piece] = splitQuery(query, { as: 'options' }).pieces;
    if (piece === undefined) throw new Error('no piece');
    return innerOptions(contextOf(piece, query)).map(
      ({ name, from, valueFrom, to, nested }) =>
        `${nested ? 'in ' : ''}${name} ${query.slice(from, valueFrom)}|${query.slice(valueFrom, to)}`,
    );
  });

// Each option inside the value of another one: what it is called, and where its value ends.
test.each([
  ['$expand=a', []],
  ['$expand=a($select=b)', ['in select $select=|b']],
  ['$expand=a($select=b;$top=1),c', ['in select $select=|b', 'in top $top=|1']],
  ['$expand=a(select=b;TOP =1)', ['in select select=|b', 'in top TOP =|1']],
  ['$expand=a($foo=b;bar=c)', ['in foo $foo=|b']],
  ['$expand=a( top=1)', []],
  [
    '$expand=a($expand=b($top=1);$skip=2)',
    ['in expand $expand=|b($top=1)', 'in top $top=|1', 'in skip $skip=|2'],
  ],
  // Brackets of a filter hold values, whatever they look like.
  [
    '$expand=a($filter=N.f(top=1,b=[count=2]);$top=3)',
    ['in filter $filter=|N.f(top=1,b=[count=2])', 'in top $top=|3'],
  ],
  ['$expand=a[top=1]', []],
  ['$expand=a[($top=1)]', []],
  ['$filter=a(top=1)', []],
  ["$expand=a($filter=b eq ';$top=1')", ["in filter $filter=|b eq ';$top=1'"]],
  // By a wrong separator, or by none.
  ['$expand=a($select=b,$top=1)', ['in select $select=|b,', 'in top $top=|1']],
  ['$filter=a eq 1 $top=5', ['top $top=|5']],
  ['$filter=a eq 1;$top=5;$skip=2', ['top $top=|5', 'skip $skip=|2']],
  ['$expand=a),$top=1', ['top $top=|1']],
  ['$expand=a($top=1', ['in top $top=|1']],
])('%s', (query, options) => {
  expect(inner(query)).toEqual(options);
});
