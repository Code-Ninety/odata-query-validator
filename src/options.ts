import type { Options } from './core/check.ts';
import { type Metadata, readMetadata } from './core/metadata.ts';
import type { Kind } from './core/pieces.ts';
import { SERVICES, type Service } from './core/services.ts';

export const KINDS: readonly Kind[] = ['url', 'options', 'filter'];

export interface Given {
  readonly service?: unknown;
  readonly as?: unknown;
  readonly from?: unknown;
  readonly strict?: unknown;
  /** The text of the `$metadata` file. */
  readonly metadata?: unknown;
}

function oneOf<T extends string>(value: unknown, known: readonly T[], label: string): T {
  const found = known.find((one) => one === value);
  if (found === undefined) throw new RangeError(`${label} is one of: ${known.join(', ')}.`);
  return found;
}

function textOf(value: unknown, label: string): string {
  if (typeof value !== 'string') throw new TypeError(`${label} must be a string.`);
  return value;
}

function setOf(metadata: Metadata | undefined, from: string, label: (name: string) => string) {
  if (metadata === undefined) {
    throw new RangeError(`${label('from')} needs ${label('metadata')}.`);
  }
  if (!metadata.sets.has(from)) {
    throw new RangeError(`The metadata has no entity set ${JSON.stringify(from)}.`);
  }
  return from;
}

/**
 * Turns what a caller wrote into the options of `check`. `label` writes the name of an option as
 * that caller knows it. Throws with words for the caller.
 */
export function chosenOptions(given: Given, label: (name: string) => string): Options {
  const { service, as, from, strict, metadata } = given;
  if (strict !== undefined && typeof strict !== 'boolean') {
    throw new TypeError(`${label('strict')} is true or false.`);
  }
  const read =
    metadata === undefined ? undefined : readMetadata(textOf(metadata, label('metadata')));
  return {
    strict,
    service:
      service === undefined ? undefined : oneOf<Service>(service, SERVICES, label('service')),
    as: as === undefined ? undefined : oneOf(as, KINDS, label('as')),
    metadata: read,
    from: from === undefined ? undefined : setOf(read, textOf(from, label('from')), label),
  };
}
