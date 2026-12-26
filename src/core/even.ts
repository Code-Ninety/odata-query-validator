/** A text made from a part of the query, and for each of its characters the place there. */
export interface Evened {
  readonly text: string;
  readonly places: readonly number[];
}

const UNRESERVED = /^[A-Za-z0-9._~-]$/;
const TRIPLET = /^%[0-9A-Fa-f]{2}/;
/** `{` to DEL: the rule `pct-encoded-no-SQUOTE` leaves these out, although they are harmless. */
const LEFT_OUT = /%7([B-Fb-f])/g;
/** What every client encodes on its own: besides these, all that is not visible ASCII. */
const ENCODED = /^(?:["<>\\^`{|}[\]]|[^!-~])$/u;
const IN_OPTIONS = /^[/?]$/;
const BEYOND_ASCII = /^\P{ASCII}$/u;
const LONE = /^[\ud800-\udfff]$/;

export interface Surrounds {
  readonly strict: boolean;
  /** `/` and `?` are only encoded in options: in a path they part it. */
  readonly options: boolean;
}

function encoded(character: string): string {
  return LONE.test(character) ? '%EF%BF%BD' : encodeURIComponent(character);
}

/** What stands for one character of the query, given the quote it stands in. */
function inQuote(character: string, quote: string, options: boolean): string {
  if (quote === '"') return BEYOND_ASCII.test(character) ? encoded(character) : character;
  const clients = ENCODED.test(character) || (options && IN_OPTIONS.test(character));
  return clients ? encoded(character) : character;
}

/** The quote that is open after `character`. */
function quoteAfter(quote: string, character: string): string {
  const single = character === "'" || character === '%27';
  if (quote === '') {
    if (single) return "'";
    return character === '"' ? '"' : '';
  }
  if (quote === "'") return single ? '' : quote;
  return character === '"' ? '' : quote;
}

/** The character or the triplet at `place`; letters, digits and `-._~` are decoded. */
function unit(query: string, place: number): { written: string; size: number } {
  const triplet = TRIPLET.exec(query.slice(place, place + 3))?.[0];
  if (triplet === undefined) {
    const written = String.fromCodePoint(query.codePointAt(place) ?? 0);
    return { written, size: written.length };
  }
  const character = String.fromCharCode(Number.parseInt(triplet.slice(1), 16));
  return { written: UNRESERVED.test(character) ? character : triplet, size: 3 };
}

/** Evens out the characters from `from` to `to`. The last place is `to`. */
export function even(query: string, from: number, to: number, around: Surrounds): Evened {
  const parts: string[] = [];
  const places: number[] = [];
  let quote = '';
  let size = 1;
  for (let place = from; place < to; place += size) {
    const next = unit(query, place);
    size = next.size;
    let { written } = next;
    const before = quote;
    quote = quoteAfter(quote, written);
    if (!around.strict && before !== '' && quote !== '') {
      written = inQuote(written, quote, around.options).replace(LEFT_OUT, '%5$1');
    }
    parts.push(written);
    for (let count = 0; count < written.length; count += 1) places.push(place);
  }
  places.push(to);
  return { text: parts.join(''), places };
}
