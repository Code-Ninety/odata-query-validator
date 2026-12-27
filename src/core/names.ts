import type { Finding } from './finding.ts';
import { type Advice, follow, nameError } from './lookup.ts';
import type { Metadata, StructuredType } from './metadata.ts';
import { optionNames } from './option-names.ts';
import type { Name, Option } from './outline.ts';
import { segments } from './path-names.ts';
import type { Piece } from './pieces.ts';
import { nearest } from './suggest.ts';
import { quoted } from './words.ts';

/** As many as `check` returns findings. */
const MOST_ADVICE = 100;
const NOT_CHECKED: Finding = {
  severity: 'warning',
  code: 'names-not-checked',
  start: 0,
  end: 0,
  message:
    'The names were not checked: it is not known which set the query reads. Give the address, a path that begins with "/", or the name of the set.',
};

interface Target {
  readonly type?: StructuredType | undefined;
  readonly finding?: Finding;
}

/** A path relative to the service starts with a set; an address has the service's own part first. */
function firstSet(
  path: Piece,
  names: readonly Name[],
  { metadata, advice }: { readonly metadata: Metadata; readonly advice: Advice },
): Target {
  const { sets, imports } = metadata;
  const index = names.findIndex(({ text }) => sets.has(text) || imports.has(text));
  const first = names[index];
  if (first !== undefined) {
    // What a function or an action answers is not looked up.
    if (!sets.has(first.text)) return {};
    const walk = { metadata, advice, aliases: new Set<string>(), through: true };
    const type = metadata.types.get(metadata.sets.get(first.text) as string);
    const found = follow(walk, type, names.slice(index + 1));
    return found.finding === undefined ? { type: found.type } : { finding: found.finding };
  }
  const [name] = names;
  if (path.rule !== 'resourcePath' || name === undefined) return { finding: NOT_CHECKED };
  if (name.text.startsWith('$') || name.text.includes('.')) return {};
  const meant = nearest(name.text, [...sets.keys(), ...imports]);
  const hint = meant === undefined ? '' : ` Did you mean "${meant}"?`;
  const message = `The service has no set ${quoted(name.text)}.${hint}`;
  return { finding: nameError('unknown-set', name, message, meant) };
}

function target(
  path: Piece | undefined,
  around: { readonly metadata: Metadata; readonly advice: Advice },
  from: string | undefined,
): Target {
  const { metadata } = around;
  if (from !== undefined && !metadata.sets.has(from)) {
    throw new RangeError(`The $metadata document has no set ${quoted(from)}.`);
  }
  if (path !== undefined) {
    return path.rule === 'odataRelativeUri' ? {} : firstSet(path, segments(path), around);
  }
  if (from === undefined) return { finding: NOT_CHECKED };
  return { type: metadata.types.get(metadata.sets.get(from) as string) };
}

/** Looks up every name of the path and the options in the service's own description. */
export function checkNames(
  path: Piece | undefined,
  options: readonly Option[],
  metadata: Metadata,
  from: string | undefined,
): readonly Finding[] {
  const around = { metadata, advice: { count: MOST_ADVICE } };
  const { type, finding } = target(path, around, from);
  if (finding === undefined) return optionNames(around, type, options);
  // Without options there is nothing that could have been checked.
  return finding === NOT_CHECKED && options.length === 0 ? [] : [finding];
}
