import type { Compiled, Grammar, State } from './abnf.ts';
import { beginsWith } from './first.ts';

/** For some rules, the only texts they may match. An empty list: the rule matches nothing. */
export type Names = Readonly<Record<string, readonly string[]>>;

export type Match =
  | { readonly outcome: 'valid' }
  | {
      readonly outcome: 'invalid';
      /** The first character that cannot stand where it stands; the length when the text ends too early. */
      readonly at: number;
      /** What was tried at that place: names of rules in lower case, and literals in double quotes. */
      readonly expected: readonly string[];
    }
  /** The text needed more steps than allowed. Nothing is known about it. */
  | { readonly outcome: 'too-complex' };

export const MAX_STEPS = 10_000_000;

/** A rule that was called at one place: where it can end, and who waits for that. */
interface Call {
  readonly rule: number;
  readonly from: number;
  readonly ends: Set<number>;
  /** Pairs of a state and the number of the call it belongs to. */
  readonly waiting: number[];
}

interface Run {
  readonly grammar: Compiled;
  readonly text: string;
  readonly names: ReadonlyMap<number, ReadonlySet<string>>;
  readonly calls: Call[];
  readonly callNumbers: Map<number, number>;
  /** For every place, what has been queued there, so that nothing is done twice. */
  readonly seen: (Set<number> | undefined)[];
  /** Triples of state, call and place. */
  readonly queue: number[];
  /** The furthest place a literal or a range has reached. */
  reached: number;
  readonly expected: Set<string>;
  expectedAt: number;
}

function add(run: Run, state: number, call: number, place: number): void {
  // Behind the furthest place, a way that cannot begin here teaches nothing.
  if (place < run.reached) {
    const begins = run.grammar.begins[state];
    if (begins !== undefined && !beginsWith(begins, run.text.charCodeAt(place))) return;
  }
  const key = call * run.grammar.states.length + state;
  let here = run.seen[place];
  if (here === undefined) {
    here = new Set();
    run.seen[place] = here;
  }
  if (here.has(key)) return;
  here.add(key);
  run.queue.push(state, call, place);
}

function miss(run: Run, place: number, label: string): void {
  if (place < run.expectedAt) return;
  if (place > run.expectedAt) run.expected.clear();
  run.expectedAt = place;
  run.expected.add(label);
}

function sameText(run: Run, state: State & { type: 'literal' }, place: number): boolean {
  const piece = run.text.slice(place, place + state.text.length);
  if (!state.anyCase) return piece === state.text;
  // Only ASCII letters have two cases in ABNF.
  return piece.replace(UPPER, (letter) => letter.toLowerCase()) === state.text;
}
const UPPER = /[A-Z]/g;

/** The end of what a literal or range takes at `place`, or -1. */
function read(run: Run, state: State & { type: 'literal' | 'range' }, place: number): number {
  if (state.type === 'literal') {
    return sameText(run, state, place) ? place + state.text.length : -1;
  }
  const code = run.text.codePointAt(place);
  if (code === undefined || code < state.low || code > state.high) return -1;
  return place + (code > 0xffff ? 2 : 1);
}

function call(run: Run, state: State & { type: 'call' }, from: number, place: number): void {
  // As the last thing of a rule, the called rule may end the caller itself.
  if (run.grammar.states[state.next]?.type === 'end' && !run.names.has(state.rule)) {
    add(run, state.entry, from, place);
    return;
  }
  const key = place * run.grammar.names.length + state.rule;
  let number = run.callNumbers.get(key);
  if (number === undefined) {
    number = run.calls.push({ rule: state.rule, from: place, ends: new Set(), waiting: [] }) - 1;
    run.callNumbers.set(key, number);
    add(run, state.entry, number, place);
  }
  const called = run.calls[number] as Call;
  called.waiting.push(state.next, from);
  for (const end of called.ends) add(run, state.next, from, end);
}

function finish(run: Run, number: number, place: number): void {
  const done = run.calls[number] as Call;
  if (done.ends.has(place)) return;
  const names = run.names.get(done.rule);
  // An empty match is not held against the names, as in the official tool.
  if (names !== undefined && place > done.from && !names.has(run.text.slice(done.from, place))) {
    return;
  }
  done.ends.add(place);
  for (let index = 0; index < done.waiting.length; index += 2) {
    add(run, done.waiting[index] as number, done.waiting[index + 1] as number, place);
  }
}

function step(run: Run, index: number, number: number, place: number): void {
  const state = run.grammar.states[index] as State;
  switch (state.type) {
    case 'end':
      finish(run, number, place);
      return;
    case 'choice':
      for (const next of state.next) add(run, next, number, place);
      return;
    case 'call':
      call(run, state, number, place);
      return;
    default: {
      const end = read(run, state, place);
      if (end < 0) {
        miss(run, place, state.label);
        return;
      }
      run.reached = Math.max(run.reached, end);
      add(run, state.next, number, end);
    }
  }
}

function namesByNumber(grammar: Compiled, names: Names): Map<number, ReadonlySet<string>> {
  const found = new Map<number, ReadonlySet<string>>();
  for (const [rule, texts] of Object.entries(names)) {
    const number = grammar.numbers.get(rule.toLowerCase());
    if (number !== undefined) found.set(number, new Set(texts));
  }
  return found;
}

/** The match with the number of steps it took, for a caller that shares one limit. */
export function matchCounted(
  grammar: Grammar,
  rule: string,
  text: string,
  options: { readonly names?: Names; readonly maxSteps?: number } = {},
): { readonly match: Match; readonly steps: number } {
  const compiled = grammar as Compiled;
  const number = compiled.numbers.get(rule.toLowerCase());
  if (number === undefined) throw new RangeError(`The grammar has no rule "${rule}".`);
  const run: Run = {
    grammar: compiled,
    text,
    names: namesByNumber(compiled, options.names ?? {}),
    calls: [{ rule: number, from: 0, ends: new Set(), waiting: [] }],
    callNumbers: new Map([[number, 0]]),
    seen: [],
    queue: [],
    reached: 0,
    expected: new Set(),
    expectedAt: 0,
  };
  const limit = options.maxSteps ?? MAX_STEPS;
  let steps = 0;
  add(run, compiled.entries[number] as number, 0, 0);
  while (run.queue.length > 0) {
    steps += 1;
    if (steps > limit) return { match: { outcome: 'too-complex' }, steps };
    const place = run.queue.pop() as number;
    const from = run.queue.pop() as number;
    step(run, run.queue.pop() as number, from, place);
  }
  const ends = (run.calls[0] as Call).ends;
  if (ends.has(text.length)) return { match: { outcome: 'valid' }, steps };
  const expected = run.expectedAt === run.reached ? [...run.expected] : [];
  // The rule could have stopped here.
  if (ends.has(run.reached)) expected.push(END_OF_TEXT);
  return { match: { outcome: 'invalid', at: run.reached, expected }, steps };
}

/** Stands in `expected` when the text could have ended at that place. */
export const END_OF_TEXT = 'end';

/** Whether `rule` can match all of `text`. Throws a RangeError for a rule the grammar does not have. */
export function match(
  grammar: Grammar,
  rule: string,
  text: string,
  options: { readonly names?: Names; readonly maxSteps?: number } = {},
): Match {
  return matchCounted(grammar, rule, text, options).match;
}
