import type { Finding } from './finding.ts';
import { SYSTEM_OPTIONS } from './options-list.ts';
import type { Piece } from './pieces.ts';
import { URL_CONVENTIONS } from './sources.ts';

const DOLLAR = /^\$/;
const TEXT = /'[^']*'/g;
const PLUSES = /\++/g;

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
  const findings: Finding[] = [];
  for (const text of value.matchAll(TEXT)) {
    for (const run of text[0].matchAll(PLUSES)) {
      const start = from + text.index + run.index;
      const end = start + run[0].length;
      const message = 'A server may read "+" as a blank. Write %2B for a plus sign.';
      const fix = { start, end, text: '%2B'.repeat(run[0].length) };
      findings.push({ severity: 'warning', code: 'raw-plus', start, end, message, fix });
    }
  }
  return findings;
}

/** What the grammar takes and not every service does. */
export function lint(pieces: readonly Piece[], query: string): Finding[] {
  const seen = new Set<string>();
  return pieces.flatMap((piece) => [...optionName(piece, seen), ...plus(piece, query)]);
}
