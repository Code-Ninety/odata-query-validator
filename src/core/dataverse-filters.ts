import { QUERY_FUNCTIONS } from './dataverse-functions.ts';
import type { Expression, Name } from './outline.ts';
import {
  DV,
  filters,
  found,
  inFilters,
  type Limit,
  notListed,
  type Rule,
} from './service-rules.ts';
import { nearest } from './suggest.ts';
import { everyExpression } from './walk.ts';

const PAGE = `${DV}/filter-rows`;
const NAMESPACE = 'Microsoft.Dynamics.CRM';

function error(code: string, message: string): Limit {
  return { code, severity: 'error', message, source: PAGE };
}

const LOOKUP = error(
  'dataverse-lookup-any',
  'Dataverse does not take any or all behind a lookup column. Ask from the other side of the relation.',
);

const lookupAny: Rule = (view) => {
  const all = inFilters(view);
  const variables = new Set(
    all.flatMap((one) => (one.kind === 'path' ? [one.lambda?.variable?.text ?? '$it'] : [])),
  );
  return all.flatMap((one) => {
    if (one.kind !== 'path' || one.lambda === undefined) return [];
    const own = variables.has(one.names[0]?.text ?? '') ? 1 : 0;
    return one.names.length - own > 1 ? [found(LOOKUP, one.lambda.operator)] : [];
  });
};

const CONDITIONS = 500;
const TOO_MANY = error('dataverse-conditions', `Dataverse takes at most ${CONDITIONS} conditions.`);

function joins(expression: Expression): Name[] {
  if (expression.kind !== 'binary') return [];
  const operator = expression.operator.text.toLowerCase();
  return operator === 'and' || operator === 'or' ? [expression.operator] : [];
}

const conditions: Rule = (view) => {
  const roots = filters(view);
  const between = [...everyExpression(roots)].flatMap(joins).sort((a, b) => a.start - b.start);
  // Every "and" and "or" adds one condition to the first of its filter.
  const extra = between[CONDITIONS - roots.length];
  return extra === undefined ? [] : [found(TOO_MANY, extra)];
};

const WILDCARDS: ReadonlyMap<string, (text: string) => boolean> = new Map([
  ['startswith', (text: string) => text.startsWith("'%")],
  ['endswith', (text: string) => text.endsWith("%'")],
]);

const wildcard: Rule = (view) => {
  return inFilters(view).flatMap((one) => {
    if (one.kind !== 'call') return [];
    const leads = WILDCARDS.get(one.name.text.toLowerCase());
    const value = one.arguments[1];
    if (leads === undefined || value?.kind !== 'literal' || !leads(value.text)) return [];
    const message = `Dataverse does not take a wildcard there in ${one.name.text}.`;
    return [found(error('dataverse-wildcard', message), { ...value })];
  });
};

/** The function that a name without the namespace, or one slip away from it, was meant to be. */
function queryFunction(written: string): string | undefined {
  if (!written.startsWith(`${NAMESPACE}.`)) return QUERY_FUNCTIONS.get(written.toLowerCase());
  const name = written.slice(NAMESPACE.length + 1);
  const meant = QUERY_FUNCTIONS.get(name.toLowerCase()) ?? nearest(name, QUERY_FUNCTIONS.values());
  return meant === name ? undefined : meant;
}

const functionName: Rule = (view) => {
  return inFilters(view).flatMap((one) => {
    if (one.kind !== 'call') return [];
    const meant = queryFunction(one.name.text);
    if (meant === undefined) return [];
    const full = `${NAMESPACE}.${meant}`;
    const limit = error('dataverse-function-name', `Write the whole name: ${full}.`);
    const { start, end } = one.name;
    return [{ ...found(limit, one.name), fix: { start, end, text: full } }];
  });
};

const LISTED: ReadonlySet<string> = new Set(['contains', 'startswith', 'endswith']);

const unlisted: Rule = (view) => {
  return notListed(view, LISTED, new Set()).map((name) => {
    const message = `"${name.text}" is not in the list of what Dataverse takes in $filter.`;
    return found(
      { code: 'dataverse-not-listed', severity: 'warning', message, source: PAGE },
      name,
    );
  });
};

export const dataverseFilters: readonly Rule[] = [
  lookupAny,
  conditions,
  wildcard,
  functionName,
  unlisted,
];
