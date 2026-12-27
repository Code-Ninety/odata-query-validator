import type { Finding, Fix } from './core/finding.ts';

/** What could move the cursor, turn the direction of the text or break the line. */
const UNSEEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;
const WIDTH = 120;
const LEAD = 60;

function clean(text: string): string {
  return text.replace(UNSEEN, (found) => '·'.repeat(found.length));
}

/** At most `WIDTH` characters around `at`, with the place where they begin. */
function cut(text: string, at: number): { readonly from: number; readonly shown: string } {
  if (text.length <= WIDTH) return { from: 0, shown: clean(text) };
  const from = Math.max(0, Math.min(at - LEAD, text.length - WIDTH));
  let shown = clean(text.slice(from, from + WIDTH));
  if (from > 0) shown = `…${shown.slice(1)}`;
  if (from + WIDTH < text.length) shown = `${shown.slice(0, -1)}…`;
  return { from, shown };
}

export function applied(query: string, { start, end, text }: Fix): string {
  return query.slice(0, start) + text + query.slice(end);
}

/** One finding as lines: the query, a mark under the wrong part, and what to do. */
export function show(query: string, { severity, start, end, message, fix, source }: Finding) {
  const { from, shown } = cut(query, start);
  const column = start - from;
  const marks = Math.max(1, Math.min(end - start, shown.length - column));
  const lines = [shown, `${' '.repeat(column)}${'^'.repeat(marks)}`];
  lines.push(`${severity}: ${clean(message)}`);
  if (fix !== undefined) lines.push(`  try: ${cut(applied(query, fix), fix.start).shown}`);
  if (source !== undefined) lines.push(`  source: ${source}`);
  return `${lines.join('\n')}\n`;
}
