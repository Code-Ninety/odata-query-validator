import type { Finding } from './finding.ts';
import type { Member, Metadata, StructuredType } from './metadata.ts';
import type { Name } from './outline.ts';
import { nearest } from './suggest.ts';
import { quoted } from './words.ts';

export function nameError(
  code: string,
  { start, end }: Name,
  message: string,
  text?: string,
): Finding {
  const fix = text === undefined ? {} : { fix: { start, end, text } };
  return { severity: 'error', code, start, end, message, ...fix };
}

function unknown(name: Name, type: StructuredType, { aliases, advice: left }: Walk): Finding {
  left.count -= 1;
  const known = left.count < 0 ? [] : [...type.members.keys(), ...aliases];
  const meant = nearest(name.text, known);
  const short = type.name.slice(type.name.lastIndexOf('.') + 1);
  const advice = meant === undefined ? '' : ` Did you mean "${meant}"?`;
  const message = `${quoted(short)} has no field ${quoted(name.text)}.${advice}`;
  return nameError('unknown-field', name, message, meant);
}

export interface Found {
  readonly finding?: Finding;
  /** The member that the last name stands for. */
  readonly member?: Member | undefined;
  /** The type behind the last name; missing where it is not known or has no members. */
  readonly type?: StructuredType | undefined;
}

/** How often a nearest name is still looked for: with thousands of names that takes long. */
export interface Advice {
  count: number;
}

export interface Walk {
  readonly metadata: Metadata;
  readonly advice: Advice;
  /** Names made by `as`. */
  readonly aliases: ReadonlySet<string>;
  /** Whether a collection may be passed through, as in $select and $expand. */
  readonly through: boolean;
}

/** Whether a name after a collection asks for a field of one of its entries. */
function isField(name: Name | undefined): boolean {
  return name !== undefined && !name.text.startsWith('$') && !name.text.includes('.');
}

/** The member a name stands for, or what is wrong with it. */
function step(walk: Walk, type: StructuredType, name: Name, next: Name | undefined): Found {
  const member = type.members.get(name.text);
  if (member === undefined) {
    const silent = type.open || walk.aliases.has(name.text);
    return silent ? {} : { finding: unknown(name, type, walk) };
  }
  if (member.collection && !walk.through && isField(next)) {
    const message = `${quoted(name.text)} holds many entries. Ask them with any or all: ${name.text}/any(x:x/...).`;
    return { finding: nameError('needs-any', name, message) };
  }
  return { member, type: walk.metadata.types.get(member.type) };
}

/** Follows the names of a path from a type. Says nothing from the first name it cannot know. */
export function follow(
  walk: Walk,
  from: StructuredType | undefined,
  names: readonly Name[],
): Found {
  let type = from;
  let member: Member | undefined;
  for (const [index, name] of names.entries()) {
    if (name.text === '*' || name.text.startsWith('$')) break;
    if (name.text.includes('.')) {
      type = walk.metadata.types.get(name.text);
      member = undefined;
      continue;
    }
    if (type === undefined) return {};
    const found = step(walk, type, name, names[index + 1]);
    if (found.finding !== undefined || found.member === undefined) return found;
    ({ member, type } = found);
  }
  return { member, type };
}
