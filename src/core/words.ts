/** The longest piece of the query that a message repeats. */
const MOST = 40;
const WORD = /^(?:\w+|.)/su;
const UNSEEN = /[\p{Cc}\p{Cf}\p{Cs}\u2028\u2029]/gu;

/** A piece of the query as a message shows it. */
export function quoted(text: string): string {
  const short = text.length > MOST ? `${text.slice(0, MOST)}...` : text;
  return `"${short.replace(UNSEEN, '·')}"`;
}

/** The word, or the sign, that begins at `place`. */
export function wordAt(query: string, place: number): string {
  return WORD.exec(query.slice(place, place + MOST + 1))?.[0] ?? '';
}

const BLANKS: ReadonlySet<string> = new Set(['" "', '"\t"', '"%20"', '"%09"']);
const KINDS: Readonly<Record<string, string>> = {
  digit: 'a digit',
  alpha: 'a letter',
  hexdig: 'a hexadecimal digit',
  end: 'the end',
};

function inWords(expected: string): string {
  if (BLANKS.has(expected)) return 'a blank';
  if (expected.startsWith('"')) return expected;
  return KINDS[expected] ?? 'another character';
}

/** At most five of the things that could have stood there. */
export function listed(expected: readonly string[]): string {
  const words = [...new Set(expected.map(inWords))];
  const end = words.indexOf('the end');
  if (end >= 0) words.splice(end, 1);
  const shown = words.slice(0, end >= 0 ? 4 : 5);
  if (end >= 0) shown.push('the end');
  const last = shown.pop() ?? '';
  return shown.length === 0 ? last : `${shown.join(', ')} or ${last}`;
}
