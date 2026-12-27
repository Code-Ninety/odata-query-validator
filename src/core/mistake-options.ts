import { type Context, error, type Family, findBare, readsUpTo, span } from './context.ts';
import type { Finding } from './finding.ts';
import { innerOptions, type Written } from './nested.ts';
import { SYSTEM_OPTIONS } from './options-list.ts';
import { URL_CONVENTIONS } from './sources.ts';
import { nearest } from './suggest.ts';
import { quoted } from './words.ts';

const BLANK = /^\s$/;
const BLANK_IN = /\s/;
const SEPARATOR = /^[,;&?]$/;

/** The blanks and the sign in front of an option. */
function separatorBefore({ bare, valueFrom }: Context, { from }: Written): [number, number] {
  let start = from;
  const blanks = () => {
    while (start > valueFrom && BLANK.test(bare.charAt(start - 1))) start -= 1;
  };
  blanks();
  if (start > valueFrom && SEPARATOR.test(bare.charAt(start - 1))) start -= 1;
  blanks();
  return [start, from];
}

/** `&` parts the options of a query, `?` a path from its options. */
function besideAnother(context: Context, place: [number, number]): Finding | undefined {
  const [start, end] = place;
  const { bare, option, valueFrom } = context;
  const path = option === '' && !BLANK_IN.test(bare.slice(valueFrom, start));
  const fix = { start, end, text: path ? '?' : '&' };
  if (bare.slice(start, end) === fix.text) return undefined;
  const message = path
    ? 'A path is parted from its options by "?".'
    : 'The options of a query are parted by "&".';
  const found = error(context, 'option-separator', place, message, { source: URL_CONVENTIONS });
  return readsUpTo(context, start) ? { ...found, fix } : found;
}

/** `;` parts the options in brackets. */
function insideBrackets(context: Context, place: [number, number]): Finding | undefined {
  const { bare } = context;
  const [start, end] = place;
  const written = bare.slice(start, end).trim();
  if (written === ';' || (written === '' && bare.charAt(start - 1) === '(')) return undefined;
  const message = 'Options inside brackets are parted by ";".';
  const advice = { text: ';', source: URL_CONVENTIONS };
  return error(context, 'expand-separator', place, message, advice);
}

const separator: Family = (context) => {
  const { cursor, valueFrom } = context;
  for (const option of innerOptions(context)) {
    const place = separatorBefore(context, option);
    if (place[0] > cursor || place[0] === valueFrom) return undefined;
    const found = (option.nested ? insideBrackets : besideAnother)(context, place);
    if (found !== undefined || !option.nested) return found;
  }
  return undefined;
};

function unknown(context: Context, name: string, place: [number, number]): Finding {
  const meant = nearest(name.slice(1), SYSTEM_OPTIONS);
  const advice = meant === undefined ? '' : ` Did you mean "$${meant}"?`;
  const message = `OData has no option ${quoted(name)}.${advice}`;
  const text = meant === undefined ? undefined : `$${meant}`;
  return error(context, 'unknown-option', place, message, { text });
}

const unknownOption: Family = (context) => {
  const { piece, option, from, valueFrom, to, query, cursor } = context;
  if (piece.name.startsWith('$') && !SYSTEM_OPTIONS.includes(option)) {
    return unknown(context, piece.name, [from, valueFrom > from ? valueFrom - 1 : to]);
  }
  const inner = innerOptions(context).find(({ name }) => !SYSTEM_OPTIONS.includes(name));
  if (inner === undefined || inner.from > cursor) return undefined;
  const end = inner.from + 1 + inner.name.length;
  return unknown(context, query.slice(inner.from, end), [inner.from, end]);
};

const NUMBER: readonly [RegExp, string] = [/^\d+$/, 'a whole number, 0 or more'];
const VALUES: ReadonlyMap<string, readonly [RegExp, string]> = new Map([
  ['top', NUMBER],
  ['skip', NUMBER],
  ['index', [/^-?\d+$/, 'a whole number']],
  ['count', [/^(?:true|false)$/i, 'true or false']],
  ['levels', [/^(?:[1-9]\d*|max)$/, 'a whole number from 1, or max']],
]);

const wrongValue: Family = (context) => {
  const { option, valueFrom, to, from, query, cursor } = context;
  const own: Written = { name: option, from, valueFrom, to, nested: false };
  for (const one of valueFrom === from ? [] : [own, ...innerOptions(context)]) {
    const [pattern, wanted] = VALUES.get(one.name) ?? [];
    if (pattern === undefined || one.valueFrom === one.to || one.from > cursor) continue;
    if (pattern.test(query.slice(one.valueFrom, one.to))) continue;
    const message = `$${one.name} takes ${wanted}.`;
    return error(context, 'wrong-value', [one.valueFrom, one.to], message);
  }
  return undefined;
};

/** A word behind a field that is neither a direction nor an operator. */
const DIRECTION = /(?<=[\w)]\s+)[a-z]\w*/i;
const DIRECTIONS = ['asc', 'desc', 'ascending', 'descending'];
const NOT_DIRECTIONS = /^(?:and|or|not|eq|ne|gt|ge|lt|le|in|has|add|sub|mul|div|divby|mod)$/i;

const sortDirection: Family = (context) => {
  if (context.option !== 'orderby') return undefined;
  const { cursor, next } = context;
  const found = findBare(context, DIRECTION, ({ 0: word, index }) => {
    return index <= next && index + word.length > cursor && !NOT_DIRECTIONS.test(word);
  });
  if (found === undefined) return undefined;
  const text = nearest(found[0], DIRECTIONS)?.replace(ENDING, '');
  const advice = text === undefined ? '' : ` Write "${text}".`;
  const message = `Behind the field stands "asc" or "desc", or a comma and the next field.${advice}`;
  return error(context, 'sort-direction', span(found), message, { text });
};
const ENDING = /ending$/;

export const options: readonly Family[] = [separator, unknownOption, wrongValue, sortDirection];
