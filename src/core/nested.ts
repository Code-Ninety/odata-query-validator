import type { Context } from './context.ts';
import { SYSTEM_OPTIONS } from './options-list.ts';

/** An option as it stands in the query. */
export interface Written {
  /** Without the `$`, in lower case. */
  readonly name: string;
  readonly from: number;
  /** Behind the `=`. */
  readonly valueFrom: number;
  to: number;
  /** Whether it stands in the brackets of $expand or $select. */
  readonly nested: boolean;
}

const NAMED = /(\$?)([a-z]+)\s{0,20}=/iy;
const BEGINS = /^[(;]$/;
const WITH_OPTIONS: ReadonlySet<string> = new Set(['expand', 'select']);

/** What stands between two brackets: options, or values of any other kind. */
interface Level {
  readonly options: boolean;
  open: Written | undefined;
}

/** The option that begins at `place`. Without its `$` it has to be a known one behind `(` or `;`. */
function optionAt(bare: string, place: number, nested: boolean): Written | undefined {
  const dollar = bare.charAt(place) === '$';
  if (!(dollar || (nested && BEGINS.test(bare.charAt(place - 1))))) return undefined;
  NAMED.lastIndex = place;
  const found = NAMED.exec(bare);
  const name = found?.[2]?.toLowerCase() ?? '';
  if (found === null || !(dollar || SYSTEM_OPTIONS.includes(name))) return undefined;
  return { name, from: place, valueFrom: place + found[0].length, to: bare.length, nested };
}

function bracket(levels: Level[], character: string, place: number): boolean {
  const level = levels.at(-1) as Level;
  if (character === '(' || character === '[') {
    const inside = level.options && level.open !== undefined && WITH_OPTIONS.has(level.open.name);
    levels.push({ options: inside && character === '(', open: undefined });
    return true;
  }
  if (character !== ')' && character !== ']') return false;
  if (levels.length > 1) {
    if (level.open !== undefined) level.open.to = place;
    levels.pop();
  }
  return true;
}

/** The options that stand inside the value of an option: in brackets, or by a wrong separator. */
export function innerOptions({ option, bare, from, valueFrom, to }: Context): Written[] {
  const found: Written[] = [];
  const levels: Level[] = [
    { options: true, open: { name: option, from, valueFrom, to, nested: false } },
  ];
  for (let place = valueFrom; place < to; place += 1) {
    if (bracket(levels, bare.charAt(place), place)) continue;
    const level = levels.at(-1) as Level;
    if (!level.options) continue;
    const next = optionAt(bare, place, levels.length > 1);
    if (next === undefined && bare.charAt(place) !== ';') continue;
    if (level.open !== undefined) level.open.to = place;
    level.open = next;
    if (next === undefined) continue;
    next.to = to;
    found.push(next);
    place = next.valueFrom - 1;
  }
  return found;
}
