import { MAX_DEPTH } from './outline.ts';

/** Quotes, brackets, unary signs, and everything that ends a run of signs. */
const TOKEN = /'(?:[^']|'')*'?|"[^"]*"?|[([]|[)\]]|-(?![\w.])|\bnot\b|\s+|./gsy;

/** The place where brackets and signs nest deeper than is read, or -1. */
export function tooDeepAt(query: string): number {
  /** For every open bracket, the signs that stand before it. */
  const levels: number[] = [];
  let signs = 0;
  let before = 0;
  for (const found of query.matchAll(TOKEN)) {
    const [token] = found;
    if (token === '(' || token === '[') {
      levels.push(signs);
      before += signs;
      signs = 0;
    } else if (token === ')' || token === ']') {
      before -= levels.pop() ?? 0;
      signs = 0;
    } else if (token === '-' || token === 'not') signs += 1;
    else if (token.trim() !== '') signs = 0;
    if (levels.length + before + signs > MAX_DEPTH) return found.index;
  }
  return -1;
}
