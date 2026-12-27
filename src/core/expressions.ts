import { literalType } from './literals.ts';
import type { Expression, Lambda, Name } from './outline.ts';
import type { Reader } from './reader.ts';
import type { Token } from './tokens.ts';

/** The order of the operators: OData 4.01, part 2, 5.1.1.17. */
const LEVELS: ReadonlyMap<string, number> = new Map([
  ['or', 1],
  ['and', 2],
  ['eq', 3],
  ['ne', 3],
  ['gt', 4],
  ['ge', 4],
  ['lt', 4],
  ['le', 4],
  ['add', 5],
  ['sub', 5],
  ['mul', 6],
  ['div', 6],
  ['divby', 6],
  ['mod', 6],
  ['has', 8],
  ['in', 8],
]);
/** `not` and `-` take only what binds tighter than they do. */
const BEHIND_UNARY = 7;
const CLOSERS: Readonly<Record<string, string>> = { '(': ')', '[': ']', '{': '}' };

function nothing(reader: Reader): Expression {
  const { place } = reader;
  return { kind: 'list', items: [], start: place, end: place };
}

/** Values up to the closing bracket. The names of named values and of JSON members are passed by. */
function values(reader: Reader, closer: string): Expression[] {
  const found: Expression[] = [];
  while (reader.peek() !== undefined && !reader.accept(closer)) {
    const item = expression(reader);
    if (!(reader.accept('=') || reader.accept(':'))) found.push(item);
    else continue;
    if (!reader.accept(',')) {
      reader.skip([closer]);
      reader.accept(closer);
      break;
    }
  }
  return found;
}

function list(reader: Reader, opener: string, start: number): Expression {
  const items = values(reader, CLOSERS[opener] as string);
  return { kind: 'list', items, start, end: reader.reached };
}

function lambda(reader: Reader, operator: Name): Lambda {
  reader.accept('(');
  if (reader.accept(')')) return { operator };
  const token = reader.take();
  if (token === undefined) return { operator };
  const variable = reader.name(token);
  reader.accept(':');
  const body = expression(reader);
  reader.accept(')');
  return { operator, variable, body };
}

function call(reader: Reader, name: Name, start: number): Expression {
  reader.accept('(');
  const found = values(reader, ')');
  const made = { kind: 'call' as const, name, arguments: found, start, end: reader.reached };
  while (reader.accept('/')) {
    reader.take();
    reader.skipBrackets();
  }
  return made;
}

const LAMBDAS: ReadonlySet<string> = new Set(['any', 'all']);

function path(reader: Reader, first: Token): Expression {
  const names = [reader.name(first)];
  const start = reader.start(first);
  for (;;) {
    const last = names.at(-1) as Name;
    if (reader.is('(')) {
      if (names.length > 1 && LAMBDAS.has(last.text.toLowerCase())) {
        names.pop();
        const found = lambda(reader, last);
        return { kind: 'path', names, lambda: found, start, end: reader.reached };
      }
      if (!(last.text.startsWith('$') || names[0]?.text === '$root')) {
        return call(reader, last, start);
      }
      reader.skipBrackets();
    }
    if (!reader.accept('/')) return { kind: 'path', names, start, end: reader.reached };
    const next = reader.take();
    if (next !== undefined) names.push(reader.name(next));
  }
}

function word(reader: Reader, token: Token): Expression {
  const start = reader.start(token);
  const next = reader.peek();
  // `duration'P1D'`, `X.Color'Red'`: a word with a quoted text stuck to it.
  if (next?.type === 'text' && next.from === token.to) {
    reader.take();
    const type = token.value.toLowerCase() === 'duration' ? 'duration' : 'other';
    const text = reader.textOf(token.from, next.to);
    return { kind: 'literal', type, text, start, end: reader.reached };
  }
  const type =
    reader.is('(') || reader.is('/') ? undefined : literalType(reader.textOf(token.from, token.to));
  if (type === undefined) return path(reader, token);
  const text = reader.textOf(token.from, token.to);
  return { kind: 'literal', type, text, start, end: reader.reached };
}

function primary(reader: Reader): Expression {
  const start = reader.place;
  const token = reader.take();
  if (token === undefined) return nothing(reader);
  if (token.type === 'word') return word(reader, token);
  if (token.type === 'text') {
    const text = reader.textOf(token.from, token.to);
    return { kind: 'literal', type: 'text', text, start, end: reader.reached };
  }
  if (token.value === '[' || token.value === '{') return list(reader, token.value, start);
  if (token.value !== '(') return nothing(reader);
  const inside = expression(reader);
  reader.accept(')');
  return inside;
}

function unary(reader: Reader): Expression {
  const signs: Name[] = [];
  while (reader.word() === 'not' || reader.is('-')) signs.push(reader.name(reader.take() as Token));
  let found = signs.length === 0 ? primary(reader) : expression(reader, BEHIND_UNARY);
  for (const operator of signs.reverse()) {
    found = { kind: 'unary', operator, operand: found, start: operator.start, end: found.end };
  }
  return found;
}

/** `in` is followed by a list in brackets, even where it holds one value. */
function operandOf(reader: Reader, operator: string, level: number): Expression {
  const start = reader.place;
  if (operator === 'in' && reader.accept('(')) return list(reader, '(', start);
  return expression(reader, level + 1);
}

export function expression(reader: Reader, lowest = 1): Expression {
  let left = unary(reader);
  for (;;) {
    const written = reader.word();
    const level = written === undefined ? undefined : LEVELS.get(written);
    if (level === undefined || level < lowest) return left;
    const operator = reader.name(reader.take() as Token);
    const right = operandOf(reader, written as string, level);
    left = { kind: 'binary', operator, left, right, start: left.start, end: right.end };
  }
}
