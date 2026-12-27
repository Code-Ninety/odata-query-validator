import type { Finding } from './finding.ts';
import { follow, nameError, type Walk } from './lookup.ts';
import type { StructuredType } from './metadata.ts';
import type { Expression, Name } from './outline.ts';
import { wrongType } from './values.ts';
import { inside } from './walk.ts';
import { quoted } from './words.ts';

type Path = Expression & { readonly kind: 'path' };

/** What names can stand for at one place of an expression. */
export interface Scope {
  readonly type: StructuredType | undefined;
  /** What `$it` stands for. */
  readonly it: StructuredType | undefined;
  readonly variables: ReadonlyMap<string, StructuredType | undefined>;
}

/** Where the walk along a path begins, and the names that are left. */
function begin({ names }: Path, scope: Scope): [StructuredType | undefined, readonly Name[]] {
  const first = names[0]?.text ?? '';
  if (first.startsWith('@') || first === '$root') return [undefined, []];
  if (first === '$it') return [scope.it, names.slice(1)];
  if (scope.variables.has(first)) return [scope.variables.get(first), names.slice(1)];
  return [scope.type, names];
}

const COMPARISONS: ReadonlySet<string> = new Set(['eq', 'ne', 'gt', 'ge', 'lt', 'le', 'in']);

function compared(walk: Walk, scope: Scope, field: Expression, value: Expression): Finding[] {
  if (field.kind !== 'path' || field.lambda !== undefined) return [];
  const [type, names] = begin(field, scope);
  // An unknown name is reported where the path itself is looked at.
  const { member } = follow({ ...walk, advice: { count: 0 } }, type, names);
  if (member === undefined || member.collection) return [];
  const values = value.kind === 'list' ? value.items : [value];
  const name = names.map(({ text }) => text).join('/');
  return values.flatMap((one) => {
    const found = one.kind === 'literal' ? wrongType(name, member.type, one) : undefined;
    return found === undefined ? [] : [found];
  });
}

type Waiting = readonly [Expression, Scope];

function path(walk: Walk, expression: Path, scope: Scope, waiting: Waiting[]): Finding[] {
  const [type, names] = begin(expression, scope);
  const found = follow(walk, type, names);
  const { lambda } = expression;
  const findings = found.finding === undefined ? [] : [found.finding];
  if (lambda === undefined) return findings;
  const last = names.at(-1);
  if (found.member?.collection === false && last !== undefined) {
    const message = `${quoted(last.text)} holds one value. any and all need a collection.`;
    findings.push(nameError('not-a-collection', last, message));
  }
  if (lambda.body !== undefined && lambda.variable !== undefined) {
    const variables = new Map(scope.variables).set(lambda.variable.text, found.type);
    waiting.push([lambda.body, { ...scope, variables }]);
  }
  return findings;
}

function comparison(walk: Walk, expression: Expression, scope: Scope): Finding[] {
  if (expression.kind !== 'binary' || !COMPARISONS.has(expression.operator.text.toLowerCase())) {
    return [];
  }
  const { left, right } = expression;
  return [...compared(walk, scope, left, right), ...compared(walk, scope, right, left)];
}

/** Looks up every name of one expression. Trees can be deep, so no recursion. */
export function expressionNames(walk: Walk, root: Expression, scope: Scope): Finding[] {
  const findings: Finding[] = [];
  const waiting: Waiting[] = [[root, scope]];
  for (let next = waiting.pop(); next !== undefined; next = waiting.pop()) {
    const [expression, at] = next;
    if (expression.kind === 'path') findings.push(...path(walk, expression, at, waiting));
    else {
      findings.push(...comparison(walk, expression, at));
      for (const child of inside(expression).toReversed()) waiting.push([child, at]);
    }
  }
  return findings;
}
