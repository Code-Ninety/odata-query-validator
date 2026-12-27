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
 * Cells further than `most` from the diagonal cannot matter: they hold `far`.
 */
function changes(a: string, b: string, most: number): number {
  const far = most + 1;
  if (Math.abs(a.length - b.length) > most) return far;
  let row = Array.from({ length: b.length + 2 }, (_, index) => Math.min(index, far));
  let next = row.slice().fill(far);
  for (let i = 1; i <= a.length; i += 1) {
    const from = Math.max(1, i - most);
    const to = Math.min(b.length, i + most);
    next[from - 1] = from === 1 ? Math.min(i, far) : far;
    let least = next[from - 1] as number;
    for (let j = from; j <= to; j += 1) {
      const swap = (row[j - 1] as number) + (a[i - 1] === b[j - 1] ? 0 : 1);
      next[j] = Math.min(swap, (row[j] as number) + 1, (next[j - 1] as number) + 1);
      least = Math.min(least, next[j] as number);
    }
    // The next line looks one cell further to the right.
    next[to + 1] = far;
    if (least > most) return far;
    [row, next] = [next, row];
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
    const count = changes(wanted, name.toLowerCase(), most);
    if (count < fewest) {
      best = name;
      fewest = count;
    }
  }
  return best;
}
