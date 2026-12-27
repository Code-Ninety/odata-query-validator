import { type Context, error, type Family, findBare, span } from './context.ts';
import { literalType } from './literals.ts';
import { NEW_IN_4 } from './sources.ts';

function old(context: Context, place: [number, number], message: string, text: string | undefined) {
  return error(context, 'old-syntax', place, message, { text, source: NEW_IN_4 });
}

const SUBSTRING_OF = /(?<![\w./])substringof\(('[^']*'),\s*([\w./]+)\)/i;

const substringOf: Family = (context) => {
  const found = findBare(context, SUBSTRING_OF);
  if (found === undefined) return undefined;
  const place = span(found);
  const written = context.query.slice(...place);
  const inside = written.slice(written.indexOf('(') + 1, -1);
  const comma = inside.lastIndexOf(',');
  const text = `contains(${inside.slice(comma + 1).trim()},${inside.slice(0, comma)})`;
  const message = `"substringof" is OData 2 and 3. Write ${text.length > 60 ? 'contains(field,text)' : text}.`;
  return old(context, place, message, text);
};

const TYPED = /(?<![\w./])(datetimeoffset|datetime|guid)'[^']*'/i;
const DATE_ONLY = /^\d{4}-\d\d-\d\d$/;
const ZONE = /(?:Z|[+-]\d\d:\d\d)$/i;

const typed: Family = (context) => {
  const found = findBare(context, TYPED);
  if (found === undefined) return undefined;
  const place = span(found);
  const [, prefix = ''] = found;
  let value = context.query.slice(place[0] + prefix.length + 1, place[1] - 1);
  const guid = prefix.toLowerCase() === 'guid';
  if (!guid && DATE_ONLY.test(value)) value += 'T00:00:00';
  if (!guid && !ZONE.test(value)) value += 'Z';
  const text = literalType(value) === undefined ? undefined : value.replace('+', '%2B');
  const message = `${prefix}'...' is OData 2 and 3. Write the value without it and without quotes.`;
  return old(context, place, message, text);
};

const SUFFIX = /(?<![\w.'%-])-?\d+(?:\.\d+)?[MLDF](?![\w'-])/i;

const suffix: Family = (context) => {
  const found = findBare(context, SUFFIX);
  if (found === undefined) return undefined;
  const text = found[0].slice(0, -1);
  const message = 'A letter behind a number is OData 2 and 3. Write the number alone.';
  return old(context, span(found), message, text);
};

const inlineCount: Family = (context) => {
  if (context.option !== 'inlinecount') return undefined;
  const value = context.query.slice(context.valueFrom, context.to).toLowerCase();
  const text = `$count=${value === 'none' ? 'false' : 'true'}`;
  const message = `"$inlinecount" is OData 2 and 3. Write ${text}.`;
  return old(context, [context.from, context.to], message, text);
};

export const oldSyntax: readonly Family[] = [inlineCount, substringOf, typed, suffix];
