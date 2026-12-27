import type { Name } from './outline.ts';
import type { Piece } from './pieces.ts';
import { type Token, tokens } from './tokens.ts';

const TRIPLETS = /(?:%[0-9A-Fa-f]{2})+/g;

function decode(text: string): string {
  return text.replace(TRIPLETS, (run) => {
    try {
      return decodeURIComponent(run);
    } catch {
      return run;
    }
  });
}

/** Walks through the tokens of a piece and tells their places in the query. */
export class Reader {
  private next = 0;
  private readonly all: readonly Token[];
  private readonly piece: Piece;

  constructor(piece: Piece) {
    this.piece = piece;
    this.all = tokens(piece.text, 0);
  }

  peek(): Token | undefined {
    return this.all[this.next];
  }

  take(): Token | undefined {
    const token = this.all[this.next];
    if (token !== undefined) this.next += 1;
    return token;
  }

  is(sign: string): boolean {
    const token = this.peek();
    return token?.type === 'sign' && token.value === sign;
  }

  accept(sign: string): boolean {
    if (!this.is(sign)) return false;
    this.next += 1;
    return true;
  }

  /** The word that comes next, in lower case. */
  word(): string | undefined {
    const token = this.peek();
    return token?.type === 'word' ? token.value.toLowerCase() : undefined;
  }

  /** The place in the query where the next token begins. */
  get place(): number {
    return this.start(this.peek());
  }

  /** The place in the query behind the token that was taken last. */
  get reached(): number {
    const token = this.all[this.next - 1];
    if (token === undefined) return this.start(this.peek());
    return this.piece.ends[token.to - 1] as number;
  }

  name(token: Token): Name {
    const end = this.piece.ends[token.to - 1] as number;
    return { text: decode(token.value), start: this.start(token), end };
  }

  start(token: Token | undefined): number {
    return this.piece.places[token?.from ?? this.piece.text.length] ?? 0;
  }

  /** Where the token stands in the piece's text; its end when there is none. */
  offset(token: Token | undefined): number {
    return token?.from ?? this.piece.text.length;
  }

  textOf(from: number, to: number): string {
    return decode(this.piece.text.slice(from, to));
  }

  /** Passes everything up to the `;` or bracket that ends what is being read. */
  skip(ends: readonly string[]): void {
    let depth = 0;
    for (let token = this.peek(); token !== undefined; token = this.peek()) {
      const sign = token.type === 'sign' ? token.value : '';
      if (depth === 0 && ends.includes(sign)) return;
      if (sign === '(' || sign === '[' || sign === '{') depth += 1;
      else if (sign === ')' || sign === ']' || sign === '}') depth -= 1;
      this.next += 1;
    }
  }

  /** Passes a pair of brackets and what is inside, if one comes next. */
  skipBrackets(): void {
    if (!this.accept('(')) return;
    this.skip([')']);
    this.accept(')');
  }
}
