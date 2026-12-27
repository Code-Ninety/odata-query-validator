import {
  atStop,
  type Context,
  error,
  type Family,
  findBare,
  helps,
  inPath,
  span,
} from './context.ts';
import { URL_CONVENTIONS } from './sources.ts';

const DOUBLE = /"[^"]*"/;
const CURLY = /[‘’“”][^‘’“”'"]*[‘’“”]/;

function asText(inside: string): string {
  return `'${inside.replaceAll("'", "''")}'`;
}

function otherQuotes(context: Context, pattern: RegExp, code: string): ReturnType<Family> {
  const found = findBare(context, pattern, (match) => atStop(context, match));
  if (found === undefined) return undefined;
  const [start, end] = span(found);
  const text = asText(context.query.slice(start + 1, end - 1));
  const message = "Texts in OData stand in single quotes, such as 'x'.";
  return error(context, code, [start, end], message, { text });
}

export const doubleQuotes: Family = (context) => otherQuotes(context, DOUBLE, 'double-quotes');
export const curlyQuotes: Family = (context) => otherQuotes(context, CURLY, 'curly-quotes');

/** What stands before a text. By the grammar a quote elsewhere is a sign like others. */
const BEFORE_TEXT = /[(=,\s]$/;
const SYSTEM_NAME = /^[$@]/;
const NO_TEXTS: ReadonlySet<string> = new Set(['search', 'skiptoken', 'deltatoken', 'id']);

/** Whether a quote that the grammar takes was meant to open a text. */
function meansText({ piece, query, option, valid }: Context, place: number): boolean {
  if (!valid) return true;
  const own = piece.rule === 'queryOption' && !SYSTEM_NAME.test(piece.name);
  return !(own || NO_TEXTS.has(option)) && BEFORE_TEXT.test(query.slice(place - 1, place));
}

const LETTER = /^[\p{L}\p{N}]/u;
const TEXT = /'[^']*'?|"[^"]*"?/g;

/** A single quote that was never closed, or an apostrophe inside a text. */
export const openQuote: Family = (context) => {
  const { query, from, to } = context;
  const texts = [...query.slice(from, to).matchAll(TEXT)].filter(([text]) => text.startsWith("'"));
  const last = texts.at(-1);
  if (last === undefined || (last[0].length > 1 && last[0].endsWith("'"))) return undefined;
  if (!meansText(context, from + last.index)) return undefined;
  for (const { index, 0: text } of texts.slice(0, -1)) {
    const close = from + index + text.length - 1;
    if (!LETTER.test(query.slice(close + 1, close + 3))) continue;
    const message = "An apostrophe inside a text is written twice: ''.";
    const fix = { start: close, end: close + 1, text: "''" };
    if (helps(context, fix)) return error(context, 'apostrophe', [close, close + 1], message, fix);
  }
  const message =
    "This text has no closing quote. An apostrophe inside a text is written twice: ''.";
  return error(context, 'unclosed-text', [from + last.index, to], message);
};

const OPERATOR_NEXT = /^(?:and|or|eq|ne|gt|ge|lt|le|in|has|add|sub|mul|div|mod|asc|desc)\b/i;

/** `'O'Brien' or Name eq 'D'Arc'`: two apostrophes, so every quote finds a partner. */
export const splitText: Family = (context) => {
  const { query, cursor } = context;
  const next = query.slice(cursor, cursor + 8);
  if (query.charAt(cursor - 1) !== "'" || !LETTER.test(next) || OPERATOR_NEXT.test(next)) {
    return undefined;
  }
  const fix = { start: cursor - 1, end: cursor, text: "''" };
  if (!helps(context, fix)) return undefined;
  const message = "An apostrophe inside a text is written twice: ''.";
  return error(context, 'apostrophe', [cursor - 1, cursor], message, fix);
};

/** `''x''`, as it is written where the whole query is itself a text. */
const DOUBLED = /(?<!')''(?!')[^']+''(?!')/;

export const doubledQuotes: Family = (context) => {
  const found = findBare(context, DOUBLED, (match) => atStop(context, match));
  if (found === undefined) return undefined;
  const message = "A text stands between single quotes, one on each side: 'x'.";
  const text = context.query.slice(found.index + 1, found.index + found[0].length - 1);
  return error(context, 'double-quotes', span(found), message, { text });
};

const INSIDE: readonly (readonly [code: string, pattern: RegExp, triplet: string, name: string])[] =
  [
    ['raw-ampersand', /&/, '%26', 'A "&"'],
    ['raw-hash', /#/, '%23', 'A "#"'],
  ];
const PERCENT = /%(?![0-9A-Fa-f]{2})/;
const QUOTED_TEXT = /'[^']*'/g;

/** The first place inside quotes that `pattern` finds. */
function insideText({ query, valueFrom, to }: Context, pattern: RegExp): number {
  for (const found of query.slice(valueFrom, to).matchAll(QUOTED_TEXT)) {
    const at = found[0].search(pattern);
    if (at >= 0) return valueFrom + found.index + at;
  }
  return -1;
}

function raw(context: Context, code: string, at: number, triplet: string, name: string) {
  const message = `${name} in a text has to be written as ${triplet}.`;
  return error(context, code, [at, at + 1], message, { text: triplet, source: URL_CONVENTIONS });
}

/** `&` and `#` end a part of an address, even where the grammar would take them. */
export const rawInText: Family = (context) => {
  if (inPath(context)) return undefined;
  for (const [code, pattern, triplet, name] of INSIDE) {
    const at = insideText(context, pattern);
    if (at >= 0) return raw(context, code, at, triplet, name);
  }
  return undefined;
};

/** `/` parts a path, also inside a key. */
export const slashInKey: Family = (context) => {
  const at = inPath(context) ? insideText(context, SLASH) : -1;
  if (at < 0) return undefined;
  const message = 'A "/" in a key has to be written as %2F.';
  const more = { text: '%2F', source: URL_CONVENTIONS };
  return error(context, 'raw-slash', [at, at + 1], message, more);
};
const SLASH = /\//;

export const badPercent: Family = (context) => {
  const at = insideText(context, PERCENT);
  return at < 0 ? undefined : raw(context, 'bad-percent', at, '%25', 'A "%"');
};

const PLUS = /\+/;

export const plusAsSpace: Family = (context) => {
  const found = findBare(context, PLUS, (match) => atStop(context, match));
  if (found === undefined) return undefined;
  const message = '"+" is not a blank in OData. Write a blank, or %20 in an address.';
  const fix = { start: found.index, end: found.index + 1, text: ' ' };
  if (!helps(context, fix)) return undefined;
  return error(context, 'plus-as-space', span(found), message, { text: ' ' });
};
