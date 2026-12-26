import { error, type Family, findBare, span } from './context.ts';
import { SYSTEM_OPTIONS } from './options-list.ts';
import { URL_CONVENTIONS } from './sources.ts';
import { nearest } from './suggest.ts';
import { quoted } from './words.ts';

const unknownOption: Family = (context) => {
  const { name } = context.piece;
  if (!name.startsWith('$') || SYSTEM_OPTIONS.includes(context.option)) return undefined;
  const meant = nearest(context.option, SYSTEM_OPTIONS);
  const advice = meant === undefined ? '' : ` Did you mean "$${meant}"?`;
  const message = `OData has no option ${quoted(name)}.${advice}`;
  const equals = context.valueFrom > context.from;
  const end = equals ? context.valueFrom - 1 : context.to;
  const text = meant === undefined ? undefined : `$${meant}`;
  return error(context, 'unknown-option', [context.from, end], message, { text });
};

const NUMBER: readonly [RegExp, string] = [/^\d+$/, 'a whole number, 0 or more'];
const VALUES: ReadonlyMap<string, readonly [RegExp, string]> = new Map([
  ['top', NUMBER],
  ['skip', NUMBER],
  ['index', [/^-?\d+$/, 'a whole number']],
  ['count', [/^(?:true|false)$/i, 'true or false']],
]);

const wrongValue: Family = (context) => {
  const rule = VALUES.get(context.option);
  const { valueFrom, to, from } = context;
  if (rule === undefined || valueFrom === from || valueFrom === to) return undefined;
  const [pattern, wanted] = rule;
  if (pattern.test(context.query.slice(valueFrom, to))) return undefined;
  const message = `$${context.option} takes ${wanted}.`;
  return error(context, 'wrong-value', [valueFrom, to], message);
};

const DIRECTION = /(?<=\s)(?:ascending|descending)\b/i;

const sortDirection: Family = (context) => {
  if (context.option !== 'orderby') return undefined;
  const found = findBare(context, DIRECTION);
  if (found === undefined) return undefined;
  const text = found[0].toLowerCase().startsWith('a') ? 'asc' : 'desc';
  const message = `The order is written "asc" or "desc". Write "${text}".`;
  return error(context, 'sort-direction', span(found), message, { text });
};

const SEPARATOR = /[,&](?=\s*\$[a-z]+=)/i;

const expandSeparator: Family = (context) => {
  if (context.option !== 'expand' && context.option !== 'select') return undefined;
  const found = findBare(context, SEPARATOR);
  if (found === undefined) return undefined;
  const message = 'Options inside brackets are parted by ";".';
  return error(context, 'expand-separator', span(found), message, {
    text: ';',
    source: URL_CONVENTIONS,
  });
};

export const options: readonly Family[] = [
  unknownOption,
  wrongValue,
  sortDirection,
  expandSeparator,
];
