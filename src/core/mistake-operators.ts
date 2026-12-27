import { atStop, type Context, error, type Family, findBare, span } from './context.ts';
import { quoted } from './words.ts';

const SYMBOL = /==|!=|<>|>=|<=|&&|\|\||=|>|<|!/;
const SYMBOLS: Readonly<Record<string, string>> = {
  '==': 'eq',
  '=': 'eq',
  '!=': 'ne',
  '<>': 'ne',
  '>=': 'ge',
  '<=': 'le',
  '>': 'gt',
  '<': 'lt',
  '&&': 'and',
  '||': 'or',
  '!': 'not',
};
const NO_BLANK_AFTER = /^[\s)]/;
const NO_BLANK_BEFORE = /[\s(=]$/;

/** The operator with the blanks it needs where the symbol stood. */
function spaced({ query, valueFrom }: Context, [start, end]: [number, number], word: string) {
  const before = start === valueFrom || NO_BLANK_BEFORE.test(query.slice(start - 1, start));
  const after = NO_BLANK_AFTER.test(query.slice(end, end + 1));
  return `${before ? '' : ' '}${word}${after ? '' : ' '}`;
}

export const symbolOperator: Family = (context) => {
  const found =
    findBare(context, SYMBOL, ({ index, 0: symbol }) => {
      return index <= context.next && index + symbol.length > context.next;
    }) ?? findBare(context, SYMBOL, (match) => atStop(context, match));
  if (found === undefined) return undefined;
  const [symbol] = found;
  const word = SYMBOLS[symbol] as string;
  const message = `"${symbol}" is not an OData operator. Write "${word}".`;
  const place = span(found);
  const text = spaced(context, place, word);
  return error(context, 'symbol-operator', place, message, { text });
};

const WORD =
  /(?<=[\w')\]"]\s+)(?:is\s+not|not\s+in|like|contains(?!\s*\()|equals|gte|lte|neq|is)\b/i;
const WORDS: Readonly<Record<string, string>> = {
  equals: 'eq',
  gte: 'ge',
  lte: 'le',
  neq: 'ne',
  is: 'eq',
  'is not': 'ne',
};
const BLANKS = /\s+/g;
const LEFT = /(?<![\w./])([\w./]+)\s*$/;
const RIGHT = /^\s*('(?:[^']|'')*'|[\w.-]+)/;

/** `like` and `contains` are functions in OData. */
function asFunction({ query }: Context, [start, end]: [number, number]): string {
  const left = LEFT.exec(query.slice(Math.max(0, start - 80), start))?.[1] ?? 'Name';
  const right = RIGHT.exec(query.slice(end, end + 80))?.[1] ?? "'x'";
  return `Write contains(${left},${right}).`;
}

export const wordOperator: Family = (context) => {
  const found = findBare(context, WORD, ({ index, 0: word }) => {
    return index <= context.next && index + word.length >= context.cursor;
  });
  if (found === undefined) return undefined;
  const written = found[0];
  const key = written.toLowerCase().replace(BLANKS, ' ');
  const other = WORDS[key];
  const place = span(found);
  let advice = other === undefined ? asFunction(context, place) : `Write "${other}".`;
  if (key === 'not in') advice = 'Write not (Field in (...)).';
  const message = `${quoted(written)} is not an OData operator. ${advice}`;
  return error(context, 'word-operator', place, message, { text: other });
};
