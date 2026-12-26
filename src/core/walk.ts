import type { Expression } from './outline.ts';

/** The expressions directly inside one. */
export function inside(expression: Expression): readonly Expression[] {
  switch (expression.kind) {
    case 'binary':
      return [expression.left, expression.right];
    case 'unary':
      return [expression.operand];
    case 'call':
      return expression.arguments;
    case 'list':
      return expression.items;
    case 'path':
      return expression.lambda?.body === undefined ? [] : [expression.lambda.body];
    default:
      return [];
  }
}

/** Every expression of a tree, in the order of the query. Trees can be deep, so no recursion. */
export function* everyExpression(roots: readonly Expression[]): Generator<Expression> {
  const waiting = roots.slice().reverse();
  for (let next = waiting.pop(); next !== undefined; next = waiting.pop()) {
    yield next;
    const children = inside(next);
    for (let index = children.length - 1; index >= 0; index -= 1) {
      waiting.push(children[index] as Expression);
    }
  }
}
