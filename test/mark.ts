import type { Finding } from '../src/core/finding.ts';

export interface Marked {
  query: string;
  start: number;
  end: number;
}

/** Reads `a «eq» 1`: the query without the marks, and the place they enclose. */
export function mark(text: string): Marked {
  const start = text.indexOf('«');
  const end = text.indexOf('»') - 1;
  if (start < 0 || end < start) throw new Error(`No marks in: ${text}`);
  return { query: text.replace('«', '').replace('»', ''), start, end };
}

/** The other way round, so that a failed test shows the place and not two numbers. */
export function show(query: string, { start, end }: { start: number; end: number }): string {
  return `${query.slice(0, start)}«${query.slice(start, end)}»${query.slice(end)}`;
}

export function applyFix(query: string, finding: Finding): string | null {
  const { fix } = finding;
  return fix === undefined ? null : query.slice(0, fix.start) + fix.text + query.slice(fix.end);
}
