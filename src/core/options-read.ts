import { expression } from './expressions.ts';
import type { Expression, Item, Name, Option } from './outline.ts';
import type { Piece } from './pieces.ts';
import { Reader } from './reader.ts';
import type { Token } from './tokens.ts';

interface Parts {
  readonly expressions: Expression[];
  readonly items: Item[];
  readonly aliases: Name[];
}

type Read = (reader: Reader, parts: Parts, ends: readonly string[]) => void;

const DIRECTIONS: ReadonlySet<string> = new Set(['asc', 'desc']);

function options(reader: Reader): Option[] {
  const found: Option[] = [];
  do {
    const name = reader.take();
    if (name !== undefined) found.push(option(reader, name, [';', ')']));
  } while (reader.accept(';'));
  return found;
}

function item(reader: Reader): Item {
  const start = reader.place;
  const names: Name[] = [];
  do {
    const token = reader.peek();
    if (token?.type !== 'word') break;
    reader.take();
    names.push(reader.name(token));
  } while (reader.accept('/'));
  let inside: Option[] = [];
  if (reader.accept('(')) {
    inside = options(reader);
    reader.skip([')']);
    reader.accept(')');
  }
  return { names, options: inside, start, end: reader.reached };
}

const items: Read = (reader, parts) => {
  do parts.items.push(item(reader));
  while (reader.accept(','));
};

const filter: Read = (reader, parts) => {
  parts.expressions.push(expression(reader));
};

const orderby: Read = (reader, parts) => {
  do {
    parts.expressions.push(expression(reader));
    if (DIRECTIONS.has(reader.word() ?? '')) reader.take();
  } while (reader.accept(','));
};

function alias(reader: Reader, parts: Parts): void {
  if (reader.word() !== 'as') return;
  reader.take();
  const name = reader.take();
  if (name !== undefined) parts.aliases.push(reader.name(name));
}

const compute: Read = (reader, parts) => {
  do {
    parts.expressions.push(expression(reader));
    alias(reader, parts);
  } while (reader.accept(','));
};

/** $apply is not read; only the names it makes are picked up. */
const apply: Read = (reader, parts, ends) => {
  let depth = 0;
  for (let token = reader.peek(); token !== undefined; token = reader.peek()) {
    if (depth === 0 && token.type === 'sign' && ends.includes(token.value)) return;
    if (reader.word() === 'as') alias(reader, parts);
    else {
      if (reader.is('(')) depth += 1;
      else if (reader.is(')')) depth -= 1;
      reader.take();
    }
  }
};

const READS: ReadonlyMap<string, Read> = new Map([
  ['filter', filter],
  ['orderby', orderby],
  ['compute', compute],
  ['apply', apply],
  ['select', items],
  ['expand', items],
]);

const DOLLAR = /^\$/;

/** An option from behind its name. `ends` are the signs that can close it. */
function option(reader: Reader, token: Token, ends: readonly string[]): Option {
  const name = reader.name(token);
  const parts: Parts = { expressions: [], items: [], aliases: [] };
  reader.accept('=');
  const from = reader.offset(reader.peek());
  if (reader.peek() !== undefined && !ends.some((end) => reader.is(end))) {
    READS.get(name.text.replace(DOLLAR, '').toLowerCase())?.(reader, parts, ends);
  }
  reader.skip(ends);
  const value = reader.textOf(from, reader.offset(reader.peek()));
  return { name, ...parts, value, start: name.start, end: reader.reached };
}

export function readOption(piece: Piece): Option {
  const reader = new Reader(piece);
  if (piece.rule !== 'boolCommonExpr') {
    const name = reader.take();
    if (name !== undefined) return option(reader, name, []);
  }
  const start = reader.place;
  const found = expression(reader);
  const name = { text: '', start, end: start };
  const parts = { expressions: [found], items: [], aliases: [] };
  return { name, ...parts, value: piece.text, start, end: reader.reached };
}
