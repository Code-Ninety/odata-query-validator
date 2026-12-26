import type { Finding } from './finding.ts';
import type { Option } from './outline.ts';

export const SERVICES = ['business-central', 'dataverse'] as const;
export type Service = (typeof SERVICES)[number];

/** What the maker's own documentation says the service does not take. */
export function checkService(
  _service: Service,
  _query: string,
  _options: readonly Option[],
): readonly Finding[] {
  throw new Error('Not written yet.');
}
