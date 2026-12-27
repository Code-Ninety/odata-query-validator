import type { Finding } from './finding.ts';
import { SYSTEM_OPTIONS } from './options-list.ts';
import type { Piece } from './pieces.ts';
import { read } from './reading.ts';
import { URL_CONVENTIONS } from './sources.ts';

const DOLLAR = /^\$/;
const TEXT = /'[^']*'/g;
const PLUSES = /\++/g;
/** The offset of a date and time. */
const OFFSET = /(?<=T\d\d:\d\d(?::\d\d(?:\.\d{1,12})?)?)\+(?=\d\d:\d\d)/gi;

/** A name of a system option as it is written, and as it is meant. */
function optionName({ name, places }: Piece, seen: Set<string>): Finding[] {
  const bare = name.replace(DOLLAR, '').toLowerCase();
  if (!SYSTEM_OPTIONS.includes(bare)) return [];
  const start = places[0] as number;
  const end = places[name.length] as number;
  const source = URL_CONVENTIONS;
  const findings: Finding[] = [];
  if (seen.has(bare)) {
    const message = `$${bare} is written twice. A service takes each option once.`;
    findings.push({ severity: 'error', code: 'repeated-option', start, end, message, source });
  }
  seen.add(bare);
  if (name === `$${bare}`) return findings;
  const dollar = name.startsWith('$');
  const message = dollar
    ? `OData 4.0 services want $${bare} in lower case.`
    : `OData 4.0 services need the "$": write $${bare}.`;
  const code = dollar ? 'lower-case' : 'missing-dollar';
  const fix = { start, end, text: `$${bare}` };
  return [...findings, { severity: 'warning', code, start, end, message, fix, source }];
}

/** `+` in a text of an option: many servers read it as a blank. */
function plus({ rule, places }: Piece, query: string): Finding[] {
  if (rule !== 'queryOption' && rule !== 'boolCommonExpr') return [];
  const from = places[0] as number;
  const value = query.slice(from, places.at(-1));
  const runs: [number, number][] = [];
  for (const text of value.matchAll(TEXT)) {
    for (const run of text[0].matchAll(PLUSES)) runs.push([text.index + run.index, run[0].length]);
  }
  const bare = value.replace(TEXT, (text) => 'q'.repeat(text.length));
  for (const { index } of bare.matchAll(OFFSET)) runs.push([index, 1]);
  return runs.map(([index, length]) => {
    const start = from + index;
    const end = start + length;
    const message = 'A server may read "+" as a blank. Write %2B for a plus sign.';
    const fix = { start, end, text: '%2B'.repeat(length) };
    return { severity: 'warning', code: 'raw-plus', start, end, message, fix };
  });
}

const MISPLACED = /^[?&$]+(?:\$|%24)?([a-z]+)$/i;

/** A name that is taken for an option of the service's own, although it was meant otherwise. */
function ownOption(pieces: readonly Piece[], index: number, query: string): Finding[] {
  const { rule, name, text, places } = pieces[index] as Piece;
  if (rule !== 'queryOption') return [];
  const start = places[0] as number;
  const end = places[name.length] as number;
  const found = { severity: 'warning', code: 'own-option' } as const;
  const meant = MISPLACED.exec(name)?.[1]?.toLowerCase();
  if (meant !== undefined && !name.startsWith('$') && SYSTEM_OPTIONS.includes(meant)) {
    const message = `This is read as an option of the service's own. Write $${meant} alone.`;
    return [{ ...found, start, end, message }];
  }
  const next = pieces[index + 1];
  if (index > 0 || text.includes('=') || !next?.name.startsWith('$') || query[start - 1] === '?') {
    return [];
  }
  if (read('resourcePath', text).outcome !== 'valid') return [];
  const message = 'A path is parted from its options by "?", not by "&".';
  return [
    { ...found, start: end, end: end + 1, message, fix: { start: end, end: end + 1, text: '?' } },
  ];
}

/** What the grammar takes and not every service does. */
export function lint(pieces: readonly Piece[], query: string): Finding[] {
  const seen = new Set<string>();
  return pieces.flatMap((piece, index) => [
    ...optionName(piece, seen),
    ...ownOption(pieces, index, query),
    ...plus(piece, query),
  ]);
}
