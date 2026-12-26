/** A small XML reader for $metadata: no recursion, no document types, no entities of a document. */

export interface Handler {
  open(name: string, attributes: ReadonlyMap<string, string>): void;
  close(): void;
}

const NAME = /[^\s<>/="'&;!?]+/y;
const SPACE = /\s*/y;
const REFERENCE = /&(#x[0-9A-Fa-f]{1,6}|#[0-9]{1,7}|[A-Za-z]+);|&/g;
const NAMED: ReadonlyMap<string, string> = new Map([
  ['amp', '&'],
  ['lt', '<'],
  ['gt', '>'],
  ['quot', '"'],
  ['apos', "'"],
]);
const HIGHEST = 0x10_ff_ff;

class Scanner {
  at = 0;
  readonly xml: string;

  constructor(xml: string) {
    this.xml = xml;
  }

  fail(message: string, at = this.at): never {
    const before = this.xml.slice(0, at).split('\n');
    const column = (before.at(-1) as string).length + 1;
    throw new SyntaxError(`line ${before.length}, column ${column}: ${message}`);
  }

  take(pattern: RegExp): string {
    pattern.lastIndex = this.at;
    const found = pattern.exec(this.xml)?.[0] ?? '';
    this.at += found.length;
    return found;
  }

  accept(text: string): boolean {
    if (!this.xml.startsWith(text, this.at)) return false;
    this.at += text.length;
    return true;
  }

  /** Passes over everything up to and including `end`, and returns what stood before it. */
  until(end: string, what: string): string {
    const found = this.xml.indexOf(end, this.at);
    if (found < 0) this.fail(`${what} is not closed.`);
    const passed = this.xml.slice(this.at, found);
    this.at = found + end.length;
    return passed;
  }

  decode(text: string, from: number): string {
    return text.replace(REFERENCE, (all, inside: string | undefined, offset: number) => {
      const named = NAMED.get(inside ?? '');
      if (named !== undefined) return named;
      if (inside?.startsWith('#') === true) {
        const code = Number(inside.startsWith('#x') ? `0${inside.slice(1)}` : inside.slice(1));
        if (code > 0 && code <= HIGHEST) return String.fromCodePoint(code);
      }
      return this.fail(`${all} is not a reference that is read.`, from + offset);
    });
  }
}

function attribute(scanner: Scanner, attributes: Map<string, string>): void {
  const start = scanner.at;
  const name = scanner.take(NAME);
  if (name === '') scanner.fail('A tag is broken.');
  scanner.take(SPACE);
  if (!scanner.accept('=')) scanner.fail('An attribute has no value.');
  scanner.take(SPACE);
  const quote = scanner.xml.charAt(scanner.at);
  if (quote !== '"' && quote !== "'") scanner.fail('A value has no quotes.');
  scanner.at += 1;
  const from = scanner.at;
  const value = scanner.until(quote, 'An attribute');
  if (value.includes('<')) scanner.fail('"<" stands inside an attribute.', from);
  if (attributes.has(name)) scanner.fail(`The attribute ${name} stands twice.`, start);
  attributes.set(name, scanner.decode(value, from));
}

interface State {
  readonly open: string[];
  rootSeen: boolean;
}

function element(scanner: Scanner, state: State, handler: Handler): void {
  const name = scanner.take(NAME);
  if (name === '') scanner.fail('A tag has no name.');
  if (state.open.length === 0) {
    if (state.rootSeen) scanner.fail('There is a second root element.');
    if (name.slice(name.indexOf(':') + 1) !== 'Edmx') {
      scanner.fail(`This is not a $metadata document: it begins with <${name.slice(0, 40)}>.`);
    }
    state.rootSeen = true;
  }
  const attributes = new Map<string, string>();
  for (;;) {
    const space = scanner.take(SPACE);
    const empty = scanner.accept('/>');
    if (empty || scanner.accept('>')) {
      handler.open(name, attributes);
      if (empty) handler.close();
      else state.open.push(name);
      return;
    }
    if (space === '') scanner.fail('A tag is broken.');
    attribute(scanner, attributes);
  }
}

function closing(scanner: Scanner, state: State, handler: Handler): void {
  const name = scanner.take(NAME);
  scanner.take(SPACE);
  const wanted = state.open.pop();
  if (name !== wanted || !scanner.accept('>')) scanner.fail('The tags do not fit each other.');
  handler.close();
}

/** Comments, CDATA and processing instructions. A document type is refused. */
function aside(scanner: Scanner): boolean {
  if (scanner.accept('<!--')) scanner.until('-->', 'A comment');
  else if (scanner.accept('<![CDATA[')) scanner.until(']]>', 'A CDATA section');
  else if (scanner.accept('<?')) scanner.until('?>', 'A processing instruction');
  else if (scanner.xml.startsWith('<!', scanner.at)) {
    scanner.fail('A document type declaration is not accepted.');
  } else return false;
  return true;
}

function text(scanner: Scanner, state: State): void {
  const from = scanner.at;
  const next = scanner.xml.indexOf('<', from);
  scanner.at = next < 0 ? scanner.xml.length : next;
  const found = scanner.xml.slice(from, scanner.at);
  if (state.open.length > 0) scanner.decode(found, from);
  else if (found.trim() !== '') scanner.fail('There is text outside the document.', from);
}

export function readXml(xml: string, handler: Handler): void {
  const scanner = new Scanner(xml);
  const state: State = { open: [], rootSeen: false };
  scanner.accept('\uFEFF');
  while (scanner.at < xml.length) {
    if (xml.charAt(scanner.at) !== '<') text(scanner, state);
    else if (aside(scanner)) continue;
    else if (scanner.accept('</')) closing(scanner, state, handler);
    else {
      scanner.at += 1;
      element(scanner, state, handler);
    }
  }
  if (!state.rootSeen || state.open.length > 0) scanner.fail('The document ends too early.');
}
