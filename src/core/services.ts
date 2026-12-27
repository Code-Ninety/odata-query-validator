import { businessCentral } from './business-central.ts';
import { dataverseFilters } from './dataverse-filters.ts';
import { dataverseOptions } from './dataverse-options.ts';
import type { Finding } from './finding.ts';
import type { Option } from './outline.ts';
import { type Rule, viewOf } from './service-rules.ts';

export const SERVICES = ['business-central', 'dataverse'] as const;
export type Service = (typeof SERVICES)[number];

const RULES: Readonly<Record<Service, readonly Rule[]>> = {
  'business-central': businessCentral,
  dataverse: [...dataverseOptions, ...dataverseFilters],
};

/** What the maker's own documentation says the service does not take. */
export function checkService(
  service: Service,
  query: string,
  options: readonly Option[],
): readonly Finding[] {
  const view = viewOf(query, options);
  return RULES[service].flatMap((rule) => rule(view));
}
