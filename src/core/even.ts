/** A text made from a part of the query, and for each of its characters the place there. */
export interface Evened {
  readonly text: string;
  /** One more than `text` has characters: the last is the end of the part. */
  readonly places: readonly number[];
  /** For each character, the place behind what it stands for. */
  readonly ends: readonly number[];
}

const UNRESERVED = /^[A-Za-z0-9._~-]$/;
const TRIPLET = /^%[0-9A-Fa-f]{2}/;
/** One character beyond ASCII in UTF-8. */
const BEYOND =
  /^(?:%[CD][0-9A-F]|%E[0-9A-F]%[89AB][0-9A-F]|%F[0-4]%[89AB][0-9A-F]%[89AB][0-9A-F])%[89AB][0-9A-F]/i;
/** `{` to DEL: the rule `pct-encoded-no-SQUOTE` leaves these out, although they are harmless. */
const LEFT_OUT = /%7([B-Fb-f])/g;
/** What every client encodes on its own: besides these, all that is not visible ASCII. */
const ENCODED = /^(?:["<>\\^`{|}[\]]|[^!-~])$/u;
const IN_OPTIONS = /^[/?]$/;
const BEYOND_ASCII = /^\P{ASCII}$/u;
/** Signs that stand for themselves outside a text, also when a client has encoded them. */
const SIGNS: ReadonlyMap<string, string> = new Map([
  ['%20', ' '],
  ['%09', '\t'],
  ['%24', '$'],
  ['%2F', '/'],
  ['%3D', '='],
  ['%40', '@'],
]);
const LONE = /^[\ud800-\udfff]$/;

export interface Surrounds {
  readonly strict: boolean;
  /** `/` and `?` are only encoded in options: in a path they part it. */
  readonly options: boolean;
  /** Whether encoded signs are read as signs: not in a value that only the service can read. */
  readonly signs: boolean;
}

function encoded(character: string): string {
  return LONE.test(character) ? '%EF%BF%BD' : encodeURIComponent(character);
}

/** Shapes such as `geography'SRID=0;Point(1 2)'`: their blanks belong to the grammar. */
const SHAPE = /geo(?:graphy|metry)$/i;

/** What stands for one character of the query, given the quote it stands in. */
function inQuote(character: string, quote: string, options: boolean): string {
  if (quote === '"') return BEYOND_ASCII.test(character) ? encoded(character) : character;
  const clients = ENCODED.test(character) || (options && IN_OPTIONS.test(character));
  return (clients ? encoded(character) : character).replace(LEFT_OUT, '%5$1');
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

/** A letter beyond ASCII that was encoded as UTF-8, or nothing. */
function letterAt(query: string, place: number): string | undefined {
  const run = BEYOND.exec(query.slice(place, place + 12))?.[0];
  if (run === undefined) return undefined;
  try {
    return decodeURIComponent(run);
  } catch {
    return undefined;
  }
}

interface Unit {
  readonly written: string;
  /** How many characters of the query it takes. */
  readonly size: number;
}

/** The character or the triplet at `place`; letters, digits and `-._~` are decoded. */
function unit(query: string, place: number): Unit {
  const triplet = TRIPLET.exec(query.slice(place, place + 3))?.[0];
  if (triplet === undefined) {
    const written = String.fromCodePoint(query.codePointAt(place) ?? 0);
    return { written, size: written.length };
  }
  const character = String.fromCharCode(Number.parseInt(triplet.slice(1), 16));
  return { written: UNRESERVED.test(character) ? character : triplet, size: 3 };
}

/** Outside a text: what a client has encoded there stands for itself. */
function plain(query: string, place: number, found: Unit, { signs, options }: Surrounds): Unit {
  if (options && !signs) return found;
  const letter = letterAt(query, place);
  if (letter !== undefined) return { written: letter, size: encodeURIComponent(letter).length };
  const sign = signs ? SIGNS.get(found.written.toUpperCase()) : undefined;
  return sign === undefined ? found : { written: sign, size: found.size };
}

/** Evens out the characters from `from` to `to`. The last place is `to`. */
export function even(query: string, from: number, to: number, around: Surrounds): Evened {
  const parts: string[] = [];
  const places: number[] = [];
  const ends: number[] = [];
  let quote = '';
  let shape = false;
  for (let place = from; place < to; ) {
    let next = unit(query, place);
    const before = quote;
    quote = quoteAfter(before, next.written);
    if (before === '' && quote !== '')
      shape = SHAPE.test(query.slice(Math.max(from, place - 9), place));
    if (!around.strict) {
      if (before === '' || shape) next = plain(query, place, next, around);
      else if (quote !== '')
        next = { ...next, written: inQuote(next.written, quote, around.options) };
    }
    const { written, size } = next;
    parts.push(written);
    for (let count = 0; count < written.length; count += 1) {
      places.push(place);
      ends.push(place + size);
    }
    place += size;
  }
  places.push(to);
  return { text: parts.join(''), places, ends };
}
