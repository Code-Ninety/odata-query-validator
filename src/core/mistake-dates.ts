import { atStop, error, type Family, findBare, span } from './context.ts';

const TIME = String.raw`\d\d:\d\d(?::\d\d(?:\.\d{1,12})?)?`;
const ZONE = String.raw`(?:Z|(?:[+-]|%2B)\d\d:\d\d)`;
const ISO = String.raw`\d{4}-\d\d-\d\d`;
/** A date and time without its zone, or with a blank between the two. */
const LOOSE = new RegExp(String.raw`(?<![\w-])(${ISO})(T|\s)(${TIME})(${ZONE})?(?![\w:])`, 'i');
/** 2026-1-5 and 2026/01/05. */
const YEAR_FIRST = /(?<![\w./-])(\d{4})([-/])(\d{1,2})\2(\d{1,2})(?![\w/-])/;
/** 01/31/2026 and 31.01.2026: nobody can know which one is the month. */
const YEAR_LAST = /(?<![\w./-])\d{1,2}([./-])\d{1,2}\1\d{4}(?![\w/-])/;

const looseTime: Family = (context) => {
  const found = findBare(context, LOOSE, (match) => atStop(context, match));
  if (found === undefined) return undefined;
  const [, date = '', between = '', time = '', zone] = found;
  const [start, end] = span(found);
  if (between.trim() !== '') {
    const message =
      'A date and time ends with "Z" for UTC, or with an offset such as %2B02:00 or -05:00.';
    return error(context, 'wrong-date', [end, end], message, { text: 'Z' });
  }
  const message = 'A date and time is written 2026-01-31T10:00:00Z.';
  const text = `${date}T${time}${zone ?? 'Z'}`;
  return error(context, 'wrong-date', [start, end], message, { text });
};

const DATE = 'A date is written year, month, day: 2026-01-31.';

const yearFirst: Family = (context) => {
  const found = findBare(context, YEAR_FIRST, (match) => atStop(context, match));
  if (found === undefined) return undefined;
  const [, year = '', , month = '', day = ''] = found;
  const text = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  return error(context, 'wrong-date', span(found), DATE, { text });
};

const yearLast: Family = (context) => {
  const found = findBare(context, YEAR_LAST, (match) => atStop(context, match));
  return found === undefined ? undefined : error(context, 'wrong-date', span(found), DATE);
};

export const dates: readonly Family[] = [looseTime, yearFirst, yearLast];
