import type { State } from './abnf.ts';

/** Stands for every character beyond ASCII. */
const BEYOND = 128;

/** Which characters a state can begin with, and whether it can end its rule without one. */
export interface Begins {
  readonly characters: Uint8Array;
  nothing: boolean;
}

export function beginsWith(begins: Begins, code: number): boolean {
  return begins.nothing || begins.characters[Math.min(code, BEYOND)] === 1;
}

function add(to: Begins, from: Begins): boolean {
  let changed = false;
  for (let code = 0; code <= BEYOND; code += 1) {
    if (from.characters[code] === 1 && to.characters[code] !== 1) {
      to.characters[code] = 1;
      changed = true;
    }
  }
  return changed;
}

function terminal(state: State, own: Begins): void {
  if (state.type === 'literal') {
    const code = state.text.charCodeAt(0);
    own.characters[Math.min(code, BEYOND)] = 1;
    if (state.anyCase) {
      own.characters[Math.min(state.text.toUpperCase().charCodeAt(0), BEYOND)] = 1;
    }
  } else if (state.type === 'range') {
    own.characters.fill(1, Math.min(state.low, BEYOND), Math.min(state.high, BEYOND) + 1);
  }
}

/** Takes over from the states that follow. True when something was learnt. */
function learn(state: State, own: Begins, of: (index: number) => Begins): boolean {
  if (state.type === 'choice') {
    let changed = false;
    for (const next of state.next) changed = take(own, of(next)) || changed;
    return changed;
  }
  if (state.type !== 'call') return false;
  const called = of(state.entry);
  if (!called.nothing) return add(own, called);
  const changed = add(own, called);
  return take(own, of(state.next)) || changed;
}

function take(own: Begins, other: Begins): boolean {
  const changed = add(own, other);
  if (!other.nothing || own.nothing) return changed;
  own.nothing = true;
  return true;
}

export function firstCharacters(states: readonly State[]): Begins[] {
  const all = states.map((state) => {
    const own: Begins = { characters: new Uint8Array(BEYOND + 1), nothing: state.type === 'end' };
    terminal(state, own);
    return own;
  });
  const of = (index: number): Begins => all[index] as Begins;
  let changed = true;
  while (changed) {
    changed = false;
    for (let index = states.length - 1; index >= 0; index -= 1) {
      changed = learn(states[index] as State, of(index), of) || changed;
    }
  }
  return all;
}
