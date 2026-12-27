import type { Evened } from './even.ts';
import type { Finding } from './finding.ts';
import { read, TooComplex } from './reading.ts';

const BLANK = /^[ \t\r\n]$/;
const BREAK = /[\r\n]/;
const WORD_END = /^[\w'.]$/;
const PUNCTUATION = /^[?&=,;()]?$/;
/** More dropped blanks than findings are shown: such a query is not judged. */
const MOST = 100;
const ANY_BLANK = /[ \t\r\n]/;

interface Run {
  readonly from: number;
  readonly to: number;
}

/** The run of blanks at `at`, or the one that ends there. */
function blanksAt(text: string, at: number): Run | undefined {
  let from = BLANK.test(text.charAt(at)) ? at : at - 1;
  if (!BLANK.test(text.charAt(from))) return undefined;
  let to = from + 1;
  while (BLANK.test(text.charAt(from - 1))) from -= 1;
  while (BLANK.test(text.charAt(to))) to += 1;
  return { from, to };
}

/** What may stand instead of the run: nothing, or for a line break between words one blank. */
function instead(text: string, { from, to }: Run): string[] {
  // Without the blank two words would run into one.
  const parts = WORD_END.test(text.charAt(from - 1)) && WORD_END.test(text.charAt(to));
  if (!BREAK.test(text.slice(from, to))) return parts ? [] : [''];
  const beside = PUNCTUATION.test(text.charAt(from - 1)) || PUNCTUATION.test(text.charAt(to));
  if (beside) return ['', ' '];
  return parts ? [' '] : [' ', ''];
}

function replaced({ text, places, ends }: Evened, { from, to }: Run, other: string): Evened {
  const start = other === '' ? [] : [places[from] as number];
  const end = other === '' ? [] : [ends[to - 1] as number];
  return {
    text: text.slice(0, from) + other + text.slice(to),
    places: [...places.slice(0, from), ...start, ...places.slice(to)],
    ends: [...ends.slice(0, from), ...end, ...ends.slice(to)],
  };
}

function warning(before: Evened, { from, to }: Run, other: string): Finding {
  const start = before.places[from] as number;
  const end = before.places[to] as number;
  const lineBreak = BREAK.test(before.text.slice(from, to));
  const what = other === '' ? 'Take it out.' : 'Write one blank.';
  return {
    severity: 'warning',
    code: lineBreak ? 'line-break' : 'extra-space',
    start,
    end,
    message: lineBreak
      ? `The OData grammar has no line breaks. ${what}`
      : `OData does not expect a blank here. ${what}`,
    fix: { start, end, text: other },
  };
}

/** The first replacement of the run at `at` with which the reader gets further. */
export function better(rule: string, now: Evened, at: number): [Evened, Finding] | undefined {
  const run = blanksAt(now.text, at);
  if (run === undefined) return undefined;
  const past = Math.max(now.places[run.to] as number, now.places[at] as number);
  for (const other of instead(now.text, run)) {
    const next = replaced(now, run, other);
    const match = read(rule, next.text);
    if (match.outcome !== 'invalid' || (next.places[match.at] as number) > past) {
      return [next, warning(now, run, other)];
    }
  }
  return undefined;
}

/** Drops the blanks the grammar does not want, one run after the other. */
export function dropBlanks(rule: string, evened: Evened, findings: Finding[]): Evened {
  if (!ANY_BLANK.test(evened.text)) return evened;
  let now = evened;
  for (let dropped = 0; dropped <= MOST; dropped += 1) {
    const match = read(rule, now.text);
    if (match.outcome !== 'invalid') return now;
    const found = better(rule, now, match.at);
    if (found === undefined) return now;
    now = found[0];
    findings.push(found[1]);
  }
  throw new TooComplex();
}
