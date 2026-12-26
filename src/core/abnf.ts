import { type Node, readRules } from './abnf-parse.ts';
import { type Begins, firstCharacters } from './first.ts';

/** A grammar in the notation of RFC 5234 and RFC 7405, ready to be matched. */
export interface Grammar {
  /** The names of all rules, in lower case: rule names ignore case. */
  readonly rules: ReadonlySet<string>;
}

/** One step of the match. The numbers `next` and `entry` are places in the list of states. */
export type State =
  | { readonly type: 'literal'; text: string; anyCase: boolean; label: string; next: number }
  | { readonly type: 'range'; low: number; high: number; label: string; next: number }
  | { readonly type: 'call'; rule: number; entry: number; next: number }
  | { readonly type: 'choice'; next: number[] }
  | { readonly type: 'end' };

export interface Compiled extends Grammar {
  readonly states: readonly State[];
  readonly begins: readonly Begins[];
  readonly names: readonly string[];
  readonly numbers: ReadonlyMap<string, number>;
  readonly entries: readonly number[];
}

/** The core rules of RFC 5234, for a grammar that does not define them. */
const CORE: Readonly<Record<string, string>> = {
  alpha: '%x41-5A / %x61-7A',
  bit: '"0" / "1"',
  char: '%x01-7F',
  cr: '%x0D',
  crlf: 'cr lf',
  ctl: '%x00-1F / %x7F',
  digit: '%x30-39',
  dquote: '%x22',
  hexdig: 'digit / "A" / "B" / "C" / "D" / "E" / "F"',
  htab: '%x09',
  lf: '%x0A',
  lwsp: '*( wsp / crlf wsp )',
  octet: '%x00-FF',
  sp: '%x20',
  vchar: '%x21-7E',
  wsp: 'sp / htab',
};

const END = 0;

interface Builder {
  readonly states: State[];
  readonly numbers: ReadonlyMap<string, number>;
  rule: string;
}

function push(builder: Builder, state: State): number {
  builder.states.push(state);
  return builder.states.length - 1;
}

/** Builds the states of a node, which go on at `next`, and returns where they begin. */
function build(builder: Builder, node: Node, next: number): number {
  switch (node.type) {
    case 'literal': {
      const { text, anyCase } = node;
      if (text === '') return next;
      const lower = anyCase ? text.toLowerCase() : text;
      const label = `"${text}"`;
      return push(builder, { type: 'literal', text: lower, anyCase, label, next });
    }
    case 'range':
      return push(builder, {
        type: 'range',
        low: node.low,
        high: node.high,
        label: builder.rule,
        next,
      });
    case 'rule': {
      const rule = builder.numbers.get(node.name);
      if (rule === undefined) {
        throw new SyntaxError(`Rule "${builder.rule}" uses "${node.name}", which is not defined.`);
      }
      return push(builder, { type: 'call', rule, entry: END, next });
    }
    case 'sequence':
      return node.parts.reduceRight((after, part) => build(builder, part, after), next);
    case 'choice': {
      const ways = node.parts.map((part) => build(builder, part, next));
      return ways.length === 1
        ? (ways[0] as number)
        : push(builder, { type: 'choice', next: ways });
    }
    case 'repeat':
      return repeat(builder, node, next);
  }
}

/** Repeats with a limit are written out as copies; without one they are a circle. */
function repeat(builder: Builder, node: Node & { type: 'repeat' }, next: number): number {
  let after = next;
  if (node.max === Number.POSITIVE_INFINITY) {
    const circle = { type: 'choice' as const, next: [next] };
    after = push(builder, circle);
    circle.next.unshift(build(builder, node.part, after));
  } else {
    for (let copy = node.min; copy < node.max; copy += 1) {
      after = push(builder, { type: 'choice', next: [build(builder, node.part, after), next] });
    }
  }
  for (let copy = 0; copy < node.min; copy += 1) after = build(builder, node.part, after);
  return after;
}

function uses(node: Node, found: Set<string>): void {
  if (node.type === 'rule') found.add(node.name);
  else if (node.type === 'repeat') uses(node.part, found);
  else if (node.type === 'sequence' || node.type === 'choice') {
    for (const part of node.parts) uses(part, found);
  }
}

function addCoreRules(rules: Map<string, Node>): void {
  const wanted = new Set<string>();
  for (const node of rules.values()) uses(node, wanted);
  // A set may grow while it is walked: a core rule can use another one.
  for (const name of wanted) {
    if (rules.has(name) || !Object.hasOwn(CORE, name)) continue;
    readRules(`${name} = ${CORE[name]}`, rules);
    uses(rules.get(name) as Node, wanted);
  }
}

/**
 * Reads the texts as one grammar; `=/` in a later text adds to a rule of an earlier one.
 * Throws a SyntaxError that names the rule for text that is no ABNF, and for a rule that is used
 * but not defined.
 */
export function compileGrammar(texts: readonly string[]): Grammar {
  const rules = new Map<string, Node>();
  for (const text of texts) readRules(text, rules);
  addCoreRules(rules);
  const names = [...rules.keys()];
  const numbers = new Map(names.map((name, number) => [name, number]));
  const builder: Builder = { states: [{ type: 'end' }], numbers, rule: '' };
  const entries = names.map((name) => {
    builder.rule = name;
    return build(builder, rules.get(name) as Node, END);
  });
  for (const state of builder.states) {
    if (state.type === 'call') state.entry = entries[state.rule] as number;
  }
  const compiled: Compiled = {
    rules: new Set(names),
    states: builder.states,
    begins: firstCharacters(builder.states),
    names,
    numbers,
    entries,
  };
  return compiled;
}
