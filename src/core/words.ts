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

/** Many things the grammar names one by one are one thing to a reader. The sign tells which. */
const GROUPS: readonly (readonly [sign: string, words: string, members: RegExp])[] = [
  [
    '"$it"',
    'a value or a name',
    /^"(?:\$\w.*|[a-zA-Z.]+|[-+_@{['(0-9]|-INF)"$|^(?:alpha|digit|sp|htab)$/,
  ],
  ['"INF"', 'a number', /^(?:"-?INF"|"NaN"|"[-+.0-9]"|digit)$/],
  ['"$filter"', 'an option such as $filter', /^"(?:\$?\w+|@)"$/],
  ['"and"', 'an operator such as eq or and', /^"[a-z]{2,5}"$|^(?:sp|htab)$/],
];
/** What may go on a word or a number that has begun. Named only when there is nothing else. */
const GOES_ON = /^(?:"[A-Fe._]"|alpha|digit|hexdig)$/;
const ONE_DIGIT = /^"\d"$/;
/** Said by another one already: a sign in its encoded form, a letter that is not in ASCII. */
const SAID = /^(?:"%[0-9A-F]{2}"|(?:identifier|searchchar|qchar)[\w-]*)$/i;
const KINDS: Readonly<Record<string, string>> = {
  digit: 'a digit',
  alpha: 'a letter',
  hexdig: 'a hexadecimal digit',
  sp: 'a blank',
  dquote: "'\"'",
};

function inWords(expected: string): string {
  if (ONE_DIGIT.test(expected)) return 'a digit';
  return expected.startsWith('"') ? expected : (KINDS[expected] ?? 'another character');
}

/** At most five of the things that could have stood there. */
export function listed(expected: readonly string[]): string {
  let left = expected.filter((one) => !(one === 'end' || one === 'htab' || SAID.test(one)));
  const words: string[] = [];
  for (const [sign, group, members] of GROUPS) {
    if (!left.includes(sign)) continue;
    words.push(group);
    left = left.filter((one) => !members.test(one));
  }
  // A name begins with a letter or "_"; it goes on with digits too.
  if (left.includes('alpha') && left.includes('"_"') && !left.includes('digit')) {
    words.push('a name');
  }
  const ends = expected.includes('end');
  const others = left.filter((one) => !GOES_ON.test(one));
  if (others.length > 0 || words.length > 0 || ends) left = others;
  words.push(...left.map(inWords));
  const shown = [...new Set(words)].slice(0, ends ? 4 : 5);
  if (ends) shown.push('the end');
  const last = shown.pop() ?? '';
  return shown.length === 0 ? last : `${shown.join(', ')} or ${last}`;
}
