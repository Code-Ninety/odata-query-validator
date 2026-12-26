/** A word, a sign or a quoted text of a piece. Places are places in its text. */
export interface Token {
  readonly type: 'sign' | 'text' | 'word';
  /** A sign in its plain form, such as `(` for `%28`; a word or text as the piece has it. */
  readonly value: string;
  readonly from: number;
  readonly to: number;
}

const BLANK = /(?:[ \t]|%20|%09)+/y;
const SIGN = /[()[\]{},:;=/]|%(?:2[89CcFf]|3[AaBb]|5[BbDd]|7[BbDd])|-(?![\dI])/y;
const DATE_OR_TIME =
  /(?:\d{4}-\d\d-\d\d(?:T\d\d(?::|%3A)\d\d(?:(?::|%3A)\d\d(?:\.\d+)?)?(?:Z|(?:\+|-|%2B)\d\d(?::|%3A)\d\d)?)?|\d\d(?::|%3A)\d\d(?:(?::|%3A)\d\d(?:\.\d+)?)?)/iy;
const DOUBLE = /(?:"|%22)(?:\\.|(?!%22)[^"\\])*(?:"|%22)?/y;
const WORD = /(?:(?!%(?:20|09|22|27|28|29|2[CcFf]|3[AaBb]|5[BbDd]|7[BbDd]))[^ \t()[\]{},:;=/'"])+/y;
const QUOTE = /'|%27/y;

function match(pattern: RegExp, text: string, from: number): string | undefined {
  pattern.lastIndex = from;
  return pattern.exec(text)?.[0];
}

/** The end of the single-quoted text that begins at `from`; `''` stands for one quote. */
function textEnd(text: string, from: number, quote: string): number {
  let place = from + quote.length;
  while (place < text.length) {
    const first = match(QUOTE, text, place);
    if (first === undefined) place += 1;
    else {
      const second = match(QUOTE, text, place + first.length);
      if (second === undefined) return place + first.length;
      place += first.length + second.length;
    }
  }
  return text.length;
}

function tokenAt(text: string, from: number): Token {
  const made = (type: Token['type'], to: number, value = text.slice(from, to)): Token => {
    return { type, value, from, to };
  };
  const quote = match(QUOTE, text, from);
  if (quote !== undefined) return made('text', textEnd(text, from, quote));
  const double = match(DOUBLE, text, from);
  if (double !== undefined) return made('text', from + double.length);
  const sign = match(SIGN, text, from);
  if (sign !== undefined) {
    return made('sign', from + sign.length, sign.length > 1 ? decodeURIComponent(sign) : sign);
  }
  const word = match(DATE_OR_TIME, text, from) ?? match(WORD, text, from);
  return made('word', from + Math.max(1, word?.length ?? 1));
}

export function tokens(text: string, from: number): Token[] {
  const found: Token[] = [];
  let place = from;
  while (place < text.length) {
    const blank = match(BLANK, text, place);
    if (blank !== undefined) place += blank.length;
    else {
      const token = tokenAt(text, place);
      found.push(token);
      place = token.to;
    }
  }
  return found;
}
