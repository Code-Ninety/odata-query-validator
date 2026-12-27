import { atStop, type Context, error, type Family, findBare, inPath, span } from './context.ts';
import { nearest } from './suggest.ts';
import { quoted } from './words.ts';

/** The `=` behind the name of an option is none. */
const SYMBOL = /={2,3}|!={1,2}|<>|=>|=<|>=|<=|&&|\|\||(?<!\$[a-z]{1,20})=|>|<|!/i;
const SYMBOLS: Readonly<Record<string, string>> = {
  '===': 'eq',
  '==': 'eq',
  '=': 'eq',
  '!==': 'ne',
  '!=': 'ne',
  '<>': 'ne',
  '>=': 'ge',
  '=>': 'ge',
  '<=': 'le',
  '=<': 'le',
  '>': 'gt',
  '<': 'lt',
  '&&': 'and',
  '||': 'or',
  '!': 'not',
};
const NO_BLANK_AFTER = /^[\s)]/;
const NO_BLANK_BEFORE = /[\s(=]$/;

/** The operator with the blanks it needs where the symbol stood. */
function spaced({ bare, valueFrom }: Context, [start, end]: [number, number], word: string) {
  const before = start === valueFrom || NO_BLANK_BEFORE.test(bare.slice(start - 1, start));
  const after = NO_BLANK_AFTER.test(bare.slice(end, end + 1));
  return `${before ? '' : ' '}${word}${after ? '' : ' '}`;
}

export const symbolOperator: Family = (context) => {
  if (inPath(context)) return undefined;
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
  /(?<=[\w')\]"]\s+)(?:is\s+not|not\s+in|like|between|(?:contains|startswith|endswith)(?!\s*\()|equals?|gte|lte|neq|is)\b/i;
const WORDS: Readonly<Record<string, string>> = {
  equal: 'eq',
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

/** `like`, `contains`, `startswith` and `endswith` are functions in OData. */
function asFunction({ query }: Context, [start, end]: [number, number], key: string): string {
  const left = LEFT.exec(query.slice(Math.max(0, start - 80), start))?.[1] ?? 'Name';
  const right = RIGHT.exec(query.slice(end, end + 80))?.[1] ?? "'x'";
  return `Write ${key === 'like' ? 'contains' : key}(${left},${right}).`;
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
  let advice = other === undefined ? asFunction(context, place, key) : `Write "${other}".`;
  if (key === 'between') advice = 'Write both limits, such as a ge 1 and a le 5.';
  if (key === 'not in') advice = 'Write not (Field in (...)).';
  const message = `${quoted(written)} is not an OData operator. ${advice}`;
  return error(context, 'word-operator', place, message, { text: other });
};

const OPERATORS = 'and or eq ne gt ge lt le in has add sub mul div divby mod'.split(
  ' ',
) as readonly string[];
/** A word behind a finished value: there only an operator can stand. */
const BEHIND_VALUE = /(?<=[\w')\]"]\s+)[A-Za-z]\w*/;
const OPERATOR_BEFORE =
  /(?<![\w./])(?:and|or|not|eq|ne|gt|ge|lt|le|in|has|add|sub|mul|div|divby|mod)\s+$/i;

export const misspeltOperator: Family = (context) => {
  const { bare, cursor, next } = context;
  const found = findBare(context, BEHIND_VALUE, ({ index, 0: word }) => {
    return (
      index <= next && index + word.length >= cursor && !OPERATORS.includes(word.toLowerCase())
    );
  });
  if (found === undefined) return undefined;
  if (OPERATOR_BEFORE.test(bare.slice(Math.max(0, found.index - 20), found.index)))
    return undefined;
  const text = nearest(found[0], OPERATORS);
  if (text === undefined) return undefined;
  const message = `${quoted(found[0])} is not an OData operator. Did you mean "${text}"?`;
  const made = error(context, 'word-operator', span(found), message, { text });
  return made.fix === undefined ? undefined : made;
};

/** `Address.City`, as in JavaScript and SQL. */
const DOTTED = /(?<![\w./'])[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)+(?=\s)/;

export const dottedPath: Family = (context) => {
  const found = findBare(context, DOTTED, (match) => atStop(context, match));
  if (found === undefined) return undefined;
  const text = found[0].replaceAll('.', '/');
  const message = `The parts of a path are joined by "/". Write ${quoted(text)}.`;
  const made = error(context, 'dotted-path', span(found), message, { text });
  return made.fix === undefined ? undefined : made;
};
