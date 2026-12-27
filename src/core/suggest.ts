/** What people write when they know another query language. */
const KNOWN: ReadonlyMap<string, string> = new Map([
  ['lower', 'tolower'],
  ['upper', 'toupper'],
  ['len', 'length'],
  ['sort', 'orderby'],
  ['order', 'orderby'],
  ['limit', 'top'],
  ['where', 'filter'],
  ['fields', 'select'],
  ['include', 'expand'],
]);

/** Longer words are not compared: no name that people mistype is this long. */
const LONGEST = 128;

/**
 * How many letters have to be changed, added or left out; more than `most` once that is sure.
 * Cells further than `most` from the diagonal cannot matter and are not filled.
 */
function changes(a: string, b: string, most: number): number {
  const far = most + 1;
  let row = Array.from({ length: b.length + 1 }, (_, index) => Math.min(index, far));
  for (let i = 1; i <= a.length; i += 1) {
    const next = new Array<number>(b.length + 1).fill(far);
    next[0] = Math.min(i, far);
    let least = next[0];
    for (let j = Math.max(1, i - most); j <= Math.min(b.length, i + most); j += 1) {
      const swap = (row[j - 1] as number) + (a[i - 1] === b[j - 1] ? 0 : 1);
      const cell = Math.min(swap, (row[j] as number) + 1, (next[j - 1] as number) + 1);
      next[j] = cell;
      least = Math.min(least, cell);
    }
    if (least > most) return far;
    row = next;
  }
  return row[b.length] as number;
}

/** The name among `names` that was most likely meant by `word`. */
export function nearest(word: string, names: Iterable<string>): string | undefined {
  if (word.length > LONGEST) return undefined;
  const wanted = word.toLowerCase();
  const all = [...names];
  const known = KNOWN.get(wanted);
  if (known !== undefined && all.includes(known)) return known;
  const most = Math.min(2, Math.floor(word.length / 3));
  let best: string | undefined;
  let fewest = most + 1;
  for (const name of all) {
    if (Math.abs(name.length - word.length) > most) continue;
    const count = changes(wanted, name.toLowerCase(), most);
    if (count < fewest) {
      best = name;
      fewest = count;
    }
  }
  return best;
}
