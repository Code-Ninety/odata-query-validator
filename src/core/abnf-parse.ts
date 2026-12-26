/** One part of a rule, as the notation writes it. */
export type Node =
  | { readonly type: 'literal'; readonly text: string; readonly anyCase: boolean }
  | { readonly type: 'range'; readonly low: number; readonly high: number }
  | { readonly type: 'rule'; readonly name: string }
  | { readonly type: 'sequence'; readonly parts: readonly Node[] }
  | { readonly type: 'choice'; readonly parts: readonly Node[] }
  | { readonly type: 'repeat'; readonly min: number; readonly max: number; readonly part: Node };

const TOKEN =
  /\s+|;[^\n]*|(%[is])?"([^"\n]*)"|%([bdx])([0-9a-f]+(?:(?:\.[0-9a-f]+)+|-[0-9a-f]+)?)|(\d*)\*(\d*)|(\d+)|([a-z][a-z0-9-]*)|([()[\]/])/iy;
const BASES: Readonly<Record<string, number>> = { b: 2, d: 10, x: 16 };
const SKIP = /^(\s|;)/;
const LEADING_ZEROS = /^0+(?=.)/;
const LINE_END = /\r?\n/;
const SET_IN = /^\s/;
const START = /^([a-z][a-z0-9-]*)\s*(=\/|=)/i;

interface Reader {
  readonly rule: string;
  readonly tokens: readonly RegExpExecArray[];
  next: number;
}

function broken(rule: string, what: string): SyntaxError {
  return new SyntaxError(`Rule "${rule}": ${what}.`);
}

function tokens(rule: string, body: string): RegExpExecArray[] {
  const found: RegExpExecArray[] = [];
  const pattern = new RegExp(TOKEN);
  while (pattern.lastIndex < body.length) {
    const from = pattern.lastIndex;
    const token = pattern.exec(body);
    if (token === null) throw broken(rule, `no ABNF at "${body.slice(from, from + 20)}"`);
    if (!SKIP.test(token[0])) found.push(token);
  }
  return found;
}

function number(rule: string, base: string, digits: string): number {
  const radix = BASES[base.toLowerCase()] ?? 16;
  const value = Number.parseInt(digits, radix);
  if (
    value.toString(radix) !== digits.toLowerCase().replace(LEADING_ZEROS, '') ||
    value > 0x10ffff
  ) {
    throw broken(rule, `"${digits}" is no character number`);
  }
  return value;
}

function values(rule: string, base: string, written: string): Node {
  const [low = '', high] = written.split('-');
  if (high !== undefined) {
    return { type: 'range', low: number(rule, base, low), high: number(rule, base, high) };
  }
  const points = written.split('.').map((digits) => number(rule, base, digits));
  const [only = 0] = points;
  if (points.length === 1) return { type: 'range', low: only, high: only };
  return { type: 'literal', text: String.fromCodePoint(...points), anyCase: false };
}

function bracket(reader: Reader, close: string): Node {
  const inside = choice(reader);
  if (reader.tokens[reader.next]?.[0] !== close) throw broken(reader.rule, `"${close}" is missing`);
  reader.next += 1;
  return inside;
}

function element(reader: Reader): Node {
  const token = reader.tokens[reader.next];
  reader.next += 1;
  const [all, kind, text, base, written, , , , name] = token ?? [];
  if (text !== undefined) {
    return { type: 'literal', text, anyCase: kind?.toLowerCase() !== '%s' };
  }
  if (base !== undefined && written !== undefined) return values(reader.rule, base, written);
  if (name !== undefined) return { type: 'rule', name: name.toLowerCase() };
  if (all === '(') return bracket(reader, ')');
  if (all === '[') return { type: 'repeat', min: 0, max: 1, part: bracket(reader, ']') };
  throw broken(reader.rule, 'something is missing');
}

function repetition(reader: Reader): Node {
  const token = reader.tokens[reader.next];
  const [, , , , , from, to, exactly] = token ?? [];
  if (from === undefined && exactly === undefined) return element(reader);
  reader.next += 1;
  const min = Number(exactly ?? (from || 0));
  const max = exactly === undefined ? Number(to || Number.POSITIVE_INFINITY) : min;
  if (max < min) throw broken(reader.rule, 'a repeat ends before it begins');
  return { type: 'repeat', min, max, part: element(reader) };
}

const ENDS: ReadonlySet<string> = new Set(['/', ')', ']']);

function sequence(reader: Reader): Node {
  const parts = [repetition(reader)];
  while (reader.next < reader.tokens.length && !ENDS.has(reader.tokens[reader.next]?.[0] ?? '')) {
    parts.push(repetition(reader));
  }
  return { type: 'sequence', parts };
}

function choice(reader: Reader): Node {
  const parts = [sequence(reader)];
  while (reader.tokens[reader.next]?.[0] === '/') {
    reader.next += 1;
    parts.push(sequence(reader));
  }
  return { type: 'choice', parts };
}

function body(rule: string, text: string): Node {
  const reader: Reader = { rule, tokens: tokens(rule, text), next: 0 };
  const node = choice(reader);
  if (reader.next < reader.tokens.length) throw broken(rule, 'a bracket closes that never opened');
  return node;
}

/** A rule begins at the start of a line; the lines that are set in go on with it. */
function statements(text: string): string[] {
  const found: string[] = [];
  for (const line of text.split(LINE_END)) {
    if (line.trim() === '' || line.startsWith(';')) continue;
    if (SET_IN.test(line) && found.length > 0) found.push(`${found.pop()}\n${line}`);
    else found.push(line);
  }
  return found;
}

/** Adds the rules of one text to `rules`. */
export function readRules(text: string, rules: Map<string, Node>): void {
  for (const statement of statements(text)) {
    const start = START.exec(statement);
    const [all = '', name = '', sign] = start ?? [];
    if (start === null) throw new SyntaxError(`No rule begins with "${statement.slice(0, 20)}".`);
    const key = name.toLowerCase();
    const node = body(name, statement.slice(all.length));
    const before = sign === '=/' ? rules.get(key) : undefined;
    rules.set(key, before === undefined ? node : { type: 'choice', parts: [before, node] });
  }
}
