import type { Finding } from './finding.ts';
import { follow, nameError } from './lookup.ts';
import type { Metadata, StructuredType } from './metadata.ts';
import { optionNames } from './option-names.ts';
import type { Name, Option } from './outline.ts';
import { segments } from './path-names.ts';
import type { Piece } from './pieces.ts';
import { nearest } from './suggest.ts';
import { quoted } from './words.ts';

const NOT_CHECKED: Finding = {
  severity: 'warning',
  code: 'names-not-checked',
  start: 0,
  end: 0,
  message:
    'The names were not checked: it is not known which set the query reads. Give the path, or name the set.',
};

interface Target {
  readonly type?: StructuredType | undefined;
  readonly finding?: Finding;
}

/** A path relative to the service starts with a set; an address has the service's own part first. */
function firstSet(path: Piece, names: readonly Name[], metadata: Metadata): Target {
  const index = names.findIndex(({ text }) => metadata.sets.has(text));
  const first = names[index];
  if (first !== undefined) {
    const walk = { metadata, aliases: new Set<string>(), through: true };
    const type = metadata.types.get(metadata.sets.get(first.text) as string);
    const found = follow(walk, type, names.slice(index + 1));
    return found.finding === undefined ? { type: found.type } : { finding: found.finding };
  }
  const [name] = names;
  if (path.rule !== 'resourcePath' || name === undefined) return { finding: NOT_CHECKED };
  if (name.text.startsWith('$') || name.text.includes('.')) return {};
  const meant = nearest(name.text, metadata.sets.keys());
  const advice = meant === undefined ? '' : ` Did you mean "${meant}"?`;
  const message = `The service has no set ${quoted(name.text)}.${advice}`;
  return { finding: nameError('unknown-set', name, message, meant) };
}

function target(path: Piece | undefined, metadata: Metadata, from: string | undefined): Target {
  if (from !== undefined && !metadata.sets.has(from)) {
    throw new RangeError(`The $metadata document has no set ${quoted(from)}.`);
  }
  if (path !== undefined) {
    return path.rule === 'odataRelativeUri' ? {} : firstSet(path, segments(path), metadata);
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
  const { type, finding } = target(path, metadata, from);
  if (finding === undefined) return optionNames(metadata, type, options);
  // Without options there is nothing that could have been checked.
  return finding === NOT_CHECKED && options.length === 0 ? [] : [finding];
}
