/** A stretch of the query. */
export interface Part {
  readonly from: number;
  readonly to: number;
}

/** `&$name=` and `&@name=` begin an option wherever a quote or a bracket was left open. */
const SURELY = /^&(?:(?:\$|%24)[a-z]+|(?:@|%40)\w+)=/i;
const OPTION_AT = /\?(?:[$@]|%24|%40)/;
/** In these, options stand in brackets: there `&` is a slip for `;`. */
const WITH_OPTIONS = /^\s*(?:\$|%24)?(?:expand|select)=/i;

/** Follows quotes and brackets from one character to the next. */
class Depth {
  quote = '';
  brackets = 0;

  take(character: string): void {
    if (this.quote !== '') {
      if (character === this.quote) this.quote = '';
    } else if (character === "'" || character === '"') this.quote = character;
    else if (character === '(' || character === '[') this.brackets += 1;
    else if (character === ')' || character === ']') this.brackets -= 1;
  }

  get open(): boolean {
    return this.quote !== '' || this.brackets > 0;
  }
}

function splitsAt(query: string, place: number, start: number, depth: Depth): boolean {
  if (query[place] !== '&') return false;
  if (SURELY.test(query.slice(place, place + 80))) {
    return depth.quote !== '' || !WITH_OPTIONS.test(query.slice(start, start + 80)) || !depth.open;
  }
  if (depth.open) return false;
  // `a eq 1 && b eq 2` is one filter; `&&$top=1` holds an empty option.
  const next = query[place + 1] === '&' && !SURELY.test(query.slice(place + 1, place + 81));
  return !next && query[place - 1] !== '&';
}

/** The options from `from` on. Empty ones are left out. */
export function optionParts(query: string, from: number): Part[] {
  const parts: Part[] = [];
  let depth = new Depth();
  let start = from;
  for (let place = from; place <= query.length; place += 1) {
    if (place === query.length || splitsAt(query, place, start, depth)) {
      if (place > start) parts.push({ from: start, to: place });
      start = place + 1;
      depth = new Depth();
    } else depth.take(query.charAt(place));
  }
  return parts;
}

/** The `?` that ends the path: the first outside quotes; where one is left open, before an option. */
export function questionMark(query: string): number {
  const depth = new Depth();
  for (let place = 0; place < query.length; place += 1) {
    if (query[place] === '?' && depth.quote === '') return place;
    depth.take(query.charAt(place));
  }
  return query.search(OPTION_AT);
}
