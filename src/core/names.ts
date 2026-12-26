import type { Finding } from './finding.ts';
import type { Metadata } from './metadata.ts';
import type { Option } from './outline.ts';
import type { Piece } from './pieces.ts';

/** Looks up every name of the path and the options in the service's own description. */
export function checkNames(
  _path: Piece | undefined,
  _options: readonly Option[],
  _metadata: Metadata,
  _from: string | undefined,
): readonly Finding[] {
  throw new Error('Not written yet.');
}
