import { compileGrammar, type Grammar } from './abnf.ts';
import { matchChain } from './chain.ts';
import { odataGrammar } from './grammar.ts';
import { GRAMMAR_TEXTS } from './grammar-text.ts';
import { MAX_STEPS, type Match, matchCounted } from './match.ts';

/** More steps than one call of `check` may take. */
export class TooComplex extends Error {}

/** The comment at `odataIdentifier` allows the letters of every language, which ALPHA leaves out. */
const LETTERS = [
  '%xAA / %xB5 / %xBA / %xC0-D6 / %xD8-F6 / %xF8-2FF / %x370-37D / %x37F-1FFF / %x200C-200D',
  '%x2070-218F / %x2C00-2FEF / %x3040-D7FF / %xF900-FDCF / %xFDF0-FFFD / %x10000-EFFFF',
].join(' / ');
/** Rules that a character beyond ASCII may stand in without being encoded: every client does that. */
const LENIENT = [
  `identifierLeadingCharacter =/ ${LETTERS}`,
  `identifierCharacter =/ ${LETTERS}`,
  'searchChar =/ %x80-10FFFF',
  'qchar-no-AMP =/ %x80-10FFFF',
].join('\n');

let lenient: Grammar | undefined;
interface Session {
  readonly strict: boolean;
  left: number;
  /** What has been read before: one piece is asked about several times. */
  readonly known: Map<string, Match>;
}
let session: Session | undefined;

/** Runs `work` with one count of steps for all its matches. */
export function withReading<T>(strict: boolean, work: () => T): T {
  if (session !== undefined) return work();
  session = { strict, left: MAX_STEPS, known: new Map() };
  try {
    return work();
  } finally {
    session = undefined;
  }
}

export function isStrict(): boolean {
  return session?.strict === true;
}

export function read(rule: string, text: string): Match {
  const key = `${rule} ${text}`;
  const known = session?.known.get(key);
  if (known !== undefined) return known;
  const match = matchChain(rule, text, readWhole) ?? readWhole(rule, text);
  session?.known.set(key, match);
  return match;
}

/**
 * Without its `$` an option may also be one of the service's own, so the grammar takes any value.
 * Who writes `filter=Name = 5` means $filter: only strict takes it by the letter.
 */
const WITHOUT_DOLLAR =
  /^(?:apply|compute|count|expand|filter|orderby|schemaversion|search|select|skip|top)=/i;

function readWhole(asked: string, text: string): Match {
  const meant = asked === 'queryOption' && !isStrict() && WITHOUT_DOLLAR.test(text);
  const rule = meant ? 'systemQueryOption' : asked;
  if (!isStrict()) lenient ??= compileGrammar([...GRAMMAR_TEXTS, LENIENT]);
  const grammar = isStrict() ? odataGrammar() : (lenient as Grammar);
  const maxSteps = session?.left ?? MAX_STEPS;
  const { match, steps } = matchCounted(grammar, rule, text, { maxSteps });
  if (session !== undefined) session.left -= steps;
  if (match.outcome === 'too-complex') throw new TooComplex();
  return match;
}
