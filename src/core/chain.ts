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

/** What stands inside a part that is one pair of brackets from end to end, or undefined. */
function inside(part: string): { readonly at: number; readonly text: string } | undefined {
  const open = OPENED.exec(part)?.[0];
  const close = CLOSED.exec(part)?.[0];
  if (part.length <= LONG || open === undefined || close === undefined) return undefined;
  const text = part.slice(open.length, part.length - close.length);
  return links(text, 0).length > 1 ? { at: open.length, text } : undefined;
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
  const [only] = parts;
  if (parts.length < 2 && (only === undefined || inside(text.slice(start)) === undefined)) {
    return undefined;
  }
  for (const [index, { from, to }] of parts.entries()) {
    const head = index === 0 ? start : 0;
    const match = matchPart(index === 0 ? rule : 'boolCommonExpr', text, { from, to, head }, one);
    if (match.outcome === 'invalid') return { ...match, at: from - head + match.at };
    if (match.outcome === 'too-complex') return match;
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
