import { expressionNames } from './expression-names.ts';
import type { Finding } from './finding.ts';
import { follow, nameError, type Walk } from './lookup.ts';
import type { StructuredType } from './metadata.ts';
import type { Item, Option } from './outline.ts';
import { quoted } from './words.ts';

const DOLLAR = /^\$/;

function key({ name }: Option): string {
  return name.text.replace(DOLLAR, '').toLowerCase();
}

interface Level {
  readonly walk: Walk;
  readonly type: StructuredType | undefined;
}

/** An item of $select or $expand, with the options in its brackets. */
function item({ walk, type }: Level, option: string, { names, options }: Item): Finding[] {
  const found = follow({ ...walk, through: true }, type, names);
  if (found.finding !== undefined) return [found.finding];
  const last = names.at(-1);
  if (option === 'expand' && found.member?.kind === 'property' && last !== undefined) {
    const message = `${quoted(last.text)} is a field, not a relation. Put it into $select.`;
    return [nameError('not-a-relation', last, message)];
  }
  return optionNames(walk, found.type, options);
}

/** The names in the options that stand side by side, for entries of one type. */
export function optionNames(
  { metadata, advice }: Pick<Walk, 'metadata' | 'advice'>,
  type: StructuredType | undefined,
  options: readonly Option[],
): Finding[] {
  const aliases = new Set(options.flatMap((option) => option.aliases.map(({ text }) => text)));
  const walk: Walk = { metadata, advice, aliases, through: false };
  const scope = { type, it: type, variables: new Map<string, StructuredType | undefined>() };
  return options.flatMap((option) => {
    if (option.name.text.startsWith('@')) return [];
    return [
      ...option.expressions.flatMap((one) => expressionNames(walk, one, scope)),
      ...option.items.flatMap((one) => item({ walk, type }, key(option), one)),
    ];
  });
}
