import type { Match } from './match.ts';

/** Shorter filters are matched as a whole. */
export const LONG = 1000;

const TOKEN = /'(?:[^']|'')*'?|[([]|[)\]]|[ \t]+(?:and|or)[ \t]+|[ \t]+|./gsy;

interface Link {
  readonly from: number;
  readonly to: number;
}

/** The conditions that `and` and `or` join outside every quote and bracket. */
function links(text: string, from: number): Link[] {
  const found: Link[] = [];
  let start = from;
  let depth = 0;
  for (const { 0: token, index } of text.slice(from).matchAll(TOKEN)) {
    if (token === '(' || token === '[') depth += 1;
    else if (token === ')' || token === ']') depth -= 1;
    else if (depth === 0 && token.length > 1 && !token.startsWith("'") && token.trim() !== '') {
      found.push({ from: start, to: from + index });
      start = from + index + token.length;
    }
  }
  found.push({ from: start, to: text.length });
  return found;
}

const FILTER = /^\$?filter=/i;

/** Where a long filter begins in the text, or -1 for any other text. */
function filterStart(rule: string, text: string): number {
  if (text.length <= LONG) return -1;
  if (rule === 'boolCommonExpr') return 0;
  return rule === 'queryOption' ? (FILTER.exec(text)?.[0].length ?? -1) : -1;
}

type One = (rule: string, text: string) => Match;

const OPENED = /^\([ \t]{0,20}/;
const CLOSED = /[ \t]{0,20}\)$/;

/** Whether the bracket that opens the text is closed by its last character. */
function onePair(text: string): boolean {
  let depth = 0;
  for (const { 0: token, index } of text.matchAll(TOKEN)) {
    if (token === '(' || token === '[') depth += 1;
    else if (token === ')' || token === ']') depth -= 1;
    if (depth === 0) return index === text.length - 1;
  }
  return false;
}

/** What stands inside a part that is one pair of brackets from end to end, or undefined. */
function inside(part: string): { readonly at: number; readonly text: string } | undefined {
  const open = OPENED.exec(part)?.[0];
  const close = CLOSED.exec(part)?.[0];
  if (part.length <= LONG || open === undefined || close === undefined) return undefined;
  if (!onePair(part)) return undefined;
  const text = part.slice(open.length, part.length - close.length);
  return links(text, 0).length > 1 ? { at: open.length, text } : undefined;
}

/** The filter that is being read, and where it begins behind `$filter=`. */
interface Chain {
  readonly rule: string;
  readonly text: string;
  readonly start: number;
  readonly parts: readonly Link[];
  readonly one: One;
}

interface Read {
  readonly match: Match;
  /** The first condition that has not been read. */
  readonly next: number;
}

/** So many conditions are read together when the first of them ends too early. */
const TOGETHER = 4;

/**
 * Reads the condition at `index`. `and` and `or` can be names: what ends too early alone, such as
 * `a eq`, may go on behind them. Undefined: only the whole text can tell.
 */
function condition({ rule, text, start, parts, one }: Chain, index: number): Read | undefined {
  const head = index === 0 ? start : 0;
  const { from } = parts[index] as Link;
  for (const [more, { to }] of parts.slice(index, index + TOGETHER).entries()) {
    const own = index === 0 ? rule : 'boolCommonExpr';
    const match = matchPart(own, text, { from, to, head }, one);
    const next = index + more + 1;
    if (match.outcome !== 'invalid') return { match, next };
    const at = from - head + match.at;
    if (at < to || next === parts.length) return { match: { ...match, at }, next };
  }
  return undefined;
}

/**
 * The grammar reads a chain of conditions from the right, in time that grows with the square of
 * its length. A long chain is right when each of its conditions is, so they are matched one by one,
 * and so are the conditions of a long chain in brackets. Undefined: not a long chain.
 */
export function matchChain(rule: string, text: string, one: One): Match | undefined {
  const start = filterStart(rule, text);
  if (start < 0) return undefined;
  const parts = links(text, start);
  if (parts.length < 2 && inside(text.slice(start)) === undefined) return undefined;
  const chain = { rule, text, start, parts, one };
  for (let index = 0; index < parts.length; ) {
    const read = condition(chain, index);
    if (read === undefined || read.match.outcome !== 'valid') return read?.match;
    index = read.next;
  }
  return { outcome: 'valid' };
}

/** One condition, with the `$filter=` in front of it when it is the first. */
function matchPart(
  rule: string,
  text: string,
  { from, to, head }: Link & { readonly head: number },
  one: One,
): Match {
  const nested = inside(text.slice(from, to));
  if (nested === undefined) return one(rule, text.slice(from - head, to));
  const match =
    matchChain('boolCommonExpr', nested.text, one) ?? one('boolCommonExpr', nested.text);
  return match.outcome === 'invalid' ? { ...match, at: head + nested.at + match.at } : match;
}
