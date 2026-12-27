import { dropBlanks } from './blanks.ts';
import { type Evened, even } from './even.ts';
import type { Finding } from './finding.ts';
import { SYSTEM_OPTIONS } from './options-list.ts';
import { optionParts, type Part, questionMark } from './parts.ts';
import { withReading } from './reading.ts';

export type Kind = 'url' | 'options' | 'filter';

/** A part of the query that is read on its own: the path, or one option. */
export interface Piece {
  /** The rule of the grammar that has to match `text`. */
  readonly rule: string;
  /** The option's name as written, such as `$filter`. Empty for a path and for a bare filter. */
  readonly name: string;
  /** What the grammar reads: the piece with its harmless differences evened out. */
  readonly text: string;
  /** For every character of `text`, and for its end, the place in the query it stands for. */
  readonly places: readonly number[];
  /** For every character of `text`, the place in the query behind what it stands for. */
  readonly ends: readonly number[];
}

const ADDRESS = /^\s*https?:\/\//i;
/** These have rules of their own for what may follow them. */
const LATER_OPTION = /&(?:\$|%24)/;
const SPECIAL = /^\/?\$(?:metadata|batch|entity)\b/i;
const SYSTEM = [...SYSTEM_OPTIONS, 'inlinecount'].join('|');
const OPTIONS = new RegExp(
  `^\\s*(?:\\?|(?:\\$|%24)(?!(?:it|root)\\b)[a-z]+(?![a-z/])|(?:@|%40)\\w+=|(?:${SYSTEM})=)`,
  'i',
);

function kindOf(query: string): Kind {
  if (ADDRESS.test(query) || SPECIAL.test(query)) return 'url';
  if (OPTIONS.test(query)) return 'options';
  if (query.startsWith('/')) return 'url';
  const mark = questionMark(query);
  const and = query.indexOf('&');
  if (mark >= 0 && (and < 0 || mark < and)) return 'url';
  return LATER_OPTION.test(query) ? 'options' : 'filter';
}

interface Plan {
  readonly path?: Part & { readonly rule: string };
  /** Where the options begin, if there are any. */
  readonly options?: number;
}

function urlPlan(query: string): Plan {
  const slash = query.startsWith('/') ? 1 : 0;
  if (SPECIAL.test(query)) {
    return { path: { rule: 'odataRelativeUri', from: slash, to: query.length } };
  }
  const mark = questionMark(query);
  const to = mark < 0 ? query.length : mark;
  const address = ADDRESS.test(query);
  const path = { rule: address ? 'odataUri' : 'resourcePath', from: slash, to };
  return mark < 0 ? { path } : { path, options: mark + 1 };
}

/** Options of the service's own, and system options whose value only the service can read. */
const OPAQUE = /^\s*(?:(?:\$|%24)?(?:deltatoken|id|skiptoken)=|(?!%24|%40)[^$@])/i;
const READ = new RegExp(`^\\s*(?:${SYSTEM})\\s*=`, 'i');

/** Evens out one part of the query for the rule that has to match it. */
export function evenedPart(
  query: string,
  rule: string,
  { from, to }: Part,
  strict: boolean,
): Evened {
  const options = !(rule === 'resourcePath' || rule === 'odataUri');
  const start = query.slice(from, from + 80);
  const opaque = rule === 'queryOption' && OPAQUE.test(start) && !READ.test(start);
  const named = opaque && !strict && start.startsWith('%24');
  if (!named) return even(query, from, to, { strict, options, signs: options && !opaque });
  const { text, places, ends } = even(query, from + 3, to, { strict, options, signs: false });
  return { text: `$${text}`, places: [from, ...places], ends: [from + 3, ...ends] };
}

function piece(
  query: string,
  rule: string,
  { from, to }: Part,
  strict: boolean,
  findings: Finding[],
): Piece {
  const raw = evenedPart(query, rule, { from, to }, strict);
  const { text, places, ends } = strict ? raw : dropBlanks(rule, raw, findings);
  const equals = text.indexOf('=');
  const name = equals < 0 ? text : text.slice(0, equals);
  return { rule, name: rule === 'queryOption' ? name : '', text, places, ends };
}

function plan(query: string, kind: Kind): Plan {
  if (kind === 'url') return urlPlan(query);
  if (kind === 'options') return { options: query.startsWith('?') ? 1 : 0 };
  return { path: { rule: 'boolCommonExpr', from: 0, to: query.length } };
}

/** Splits a query at `?` and `&` and evens out what every client encodes on its own. */
export function splitQuery(
  query: string,
  options: { readonly as?: Kind | undefined; readonly strict?: boolean | undefined } = {},
): { readonly pieces: readonly Piece[]; readonly findings: readonly Finding[] } {
  const strict = options.strict === true;
  return withReading(strict, () => {
    const { path, options: from } = plan(query, options.as ?? kindOf(query));
    const findings: Finding[] = [];
    const pieces = path === undefined ? [] : [piece(query, path.rule, path, strict, findings)];
    for (const part of from === undefined ? [] : optionParts(query, from)) {
      pieces.push(piece(query, 'queryOption', part, strict, findings));
    }
    return { pieces, findings };
  });
}
