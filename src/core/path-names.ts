import type { Name } from './outline.ts';
import type { Piece } from './pieces.ts';
import { Reader } from './reader.ts';

/** The names between the slashes of a path, without the keys in brackets. */
export function segments(path: Piece): Name[] {
  const reader = new Reader(path);
  const found: Name[] = [];
  let begins = true;
  for (let token = reader.take(); token !== undefined; token = reader.take()) {
    if (token.type === 'sign' && token.value === '(') {
      reader.skip([')']);
      reader.accept(')');
    } else if (token.type === 'sign') begins = token.value === '/' || begins;
    else if (begins) {
      found.push(reader.name(token));
      begins = false;
    }
  }
  return found;
}
