import { type Context, error, type Family, findBare, helps, isOpaque } from './context.ts';

const CLOSING: Readonly<Record<string, string>> = { '(': ')', '[': ']' };

interface Balance {
  /** The places of the brackets that are still open at the end. */
  readonly open: number[];
  /** The first bracket that closes nothing, or -1. */
  readonly extra: number;
  /** The open bracket that `extra` does not fit, if there is one. */
  readonly unfit?: number | undefined;
}

function balance({ bare, from, to }: Context): Balance {
  const open: number[] = [];
  for (let place = from; place < to; place += 1) {
    const character = bare.charAt(place);
    if (character === '(' || character === '[') open.push(place);
    else if (character === ')' || character === ']') {
      const unfit = open.pop();
      if (CLOSING[bare.charAt(unfit ?? -1)] !== character) return { open, extra: place, unfit };
    }
  }
  return { open, extra: -1 };
}

/** Behind an open quote that the grammar takes, a bracket is a sign like others. */
function takesAnyBracket(context: Context): boolean {
  const { bare, from, to } = context;
  return isOpaque(context) || bare.slice(from, to).split("'").length % 2 === 0;
}

export const missingBracket: Family = (context) => {
  const { open, extra } = balance(context);
  const last = open.at(-1);
  if (extra >= 0 || last === undefined) return undefined;
  const { to, bare, valid, cursor } = context;
  if (valid && takesAnyBracket(context)) return undefined;
  const closing = CLOSING[bare.charAt(last)] as string;
  const fix = { start: to, end: to, text: closing };
  if (!valid && cursor < to && !helps(context, fix)) return undefined;
  const message = `"${closing}" is missing: the "${bare.charAt(last)}" at character ${last + 1} is still open.`;
  return {
    severity: 'error',
    code: 'missing-bracket',
    start: to,
    end: to,
    message,
    fix,
  };
};

export const extraBracket: Family = (context) => {
  const { extra, unfit } = balance(context);
  if (extra < 0 || (context.valid && takesAnyBracket(context))) return undefined;
  if (unfit !== undefined) {
    const text = CLOSING[context.bare.charAt(unfit)] as string;
    const fits = `"${context.bare.charAt(unfit)}" at character ${unfit + 1}`;
    const words = `"${context.bare.charAt(extra)}" does not close the ${fits}. Write "${text}".`;
    return error(context, 'extra-bracket', [extra, extra + 1], words, { text });
  }
  const message = `This "${context.bare.charAt(extra)}" closes nothing. Take it out.`;
  return error(context, 'extra-bracket', [extra, extra + 1], message, { text: '' });
};

const LIST = /(?<=\sin\s{1,20})(?![([@\s])[^()]+?(?=\s{1,20}(?:and|or)\b|\)|$)/i;

export const listBrackets: Family = (context) => {
  const found = findBare(context, LIST, ({ index }) => index <= context.next + 1);
  if (found === undefined) return undefined;
  const place: [number, number] = [found.index, found.index + found[0].length];
  const message = 'The values behind "in" stand in brackets, such as (1,2).';
  const text = `(${context.query.slice(...place)})`;
  return error(context, 'list-brackets', place, message, { text });
};

/** A comma with no item behind it, or before it. */
const EMPTY = /,(?<=,\s*,)|,(?=\s*(?:[);]|$))|(?<=^|[=(]),/;

export const emptyItem: Family = (context) => {
  const found = findBare(context, EMPTY);
  if (found === undefined) return undefined;
  const message =
    'There is nothing between two commas, or behind the last one. Take the comma out.';
  return error(context, 'empty-item', [found.index, found.index + 1], message, { text: '' });
};

const WORD_NEXT = /^(?:and|or|eq|ne|gt|ge|lt|le|in|has|add|sub|mul|div|mod|asc|desc)\b/i;
const WORD_BEFORE = /(?<![\w./])(?:and|or|not|eq|ne|gt|ge|lt|le|in|has|add|sub|mul|div|mod)$/i;
const ENDS_A_VALUE = /[\w')\]]$/;

/** The grammar takes `not(` for a function of the service's own. */
const NOT_BRACKET = /(?<![\w./$@])not(?=\()/i;

/** The longest operator: a value may have eaten that much of the word behind it. */
const REACH = 5;

/** Where a blank would part two words, at the stop or just before it. */
function gap({ query, bare, cursor, from, valueFrom }: Context): number | undefined {
  const not = NOT_BRACKET.exec(bare.slice(valueFrom, cursor));
  if (not !== null) return valueFrom + not.index + 3;
  if (WORD_BEFORE.test(query.slice(Math.max(0, cursor - 8), cursor))) return cursor;
  for (let place = cursor; place > Math.max(from, cursor - REACH); place -= 1) {
    const before = query.slice(Math.max(0, place - 8), place);
    if (ENDS_A_VALUE.test(before) && WORD_NEXT.test(query.slice(place, place + 8))) return place;
  }
  return undefined;
}

export const missingSpace: Family = (context) => {
  const place = context.cursor < context.to ? gap(context) : undefined;
  if (place === undefined) return undefined;
  const fix = { start: place, end: place, text: ' ' };
  if (!helps(context, fix)) return undefined;
  return error(context, 'missing-space', [place, place], 'A blank is missing here.', { text: ' ' });
};
