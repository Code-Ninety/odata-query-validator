import type { Finding } from './finding.ts';
import { FUNCTIONS } from './functions.ts';
import type { Expression, Name } from './outline.ts';
import {
  BC,
  filters,
  found,
  inFilters,
  key,
  type Limit,
  notListed,
  type Rule,
  type View,
} from './service-rules.ts';
import { everyExpression } from './walk.ts';

const LIMITATIONS = `${BC}/odata-known-limitations`;
const EXPRESSIONS = `${BC}/use-filter-expressions-in-odata-uris`;

const OR_FIELDS: Limit = {
  code: 'bc-or-fields',
  severity: 'error',
  message:
    'Business Central does not take "or" between two different fields. Ask for each field on its own.',
  source: LIMITATIONS,
};
const LAMBDA: Limit = {
  code: 'bc-lambda',
  severity: 'error',
  message:
    'Business Central OData APIs do not take any and all. The page says the filter is ignored.',
  source: LIMITATIONS,
};
const IN: Limit = {
  code: 'bc-in',
  severity: 'warning',
  message: 'Business Central takes "in" only with $schemaversion=2.1.',
  source: EXPRESSIONS,
};
const NESTED: Limit = {
  code: 'bc-nested-function',
  severity: 'warning',
  message: 'Business Central takes a function inside a function only with $schemaversion=2.1.',
  source: EXPRESSIONS,
};

function fieldsOf(expression: Expression): Set<string> {
  const fields = new Set<string>();
  for (const one of everyExpression([expression])) {
    if (one.kind === 'path' && one.lambda === undefined) {
      fields.add(one.names.map(({ text }) => text).join('/'));
    }
  }
  return fields;
}

/** Only the first such `or` of each filter is named. */
const orFields: Rule = (view) => {
  return filters(view).flatMap((filter) => {
    for (const one of everyExpression([filter])) {
      if (one.kind !== 'binary' || one.operator.text.toLowerCase() !== 'or') continue;
      if (fieldsOf(one).size > 1) return [found(OR_FIELDS, one.operator)];
    }
    return [];
  });
};

const lambda: Rule = (view) => {
  return inFilters(view).flatMap((one) => {
    return one.kind === 'path' && one.lambda !== undefined
      ? [found(LAMBDA, one.lambda.operator)]
      : [];
  });
};

function newSchema({ options }: View): boolean {
  return options.some(({ option }) => key(option) === 'schemaversion' && option.value === '2.1');
}

const inList: Rule = (view) => {
  if (newSchema(view)) return [];
  return inFilters(view).flatMap((one) => {
    return one.kind === 'binary' && one.operator.text.toLowerCase() === 'in'
      ? [found(IN, one.operator)]
      : [];
  });
};

function isFunction(name: Name): boolean {
  return FUNCTIONS.has(name.text.toLowerCase());
}

const nested: Rule = (view) => {
  if (newSchema(view)) return [];
  const names = new Map<number, Name>();
  for (const one of inFilters(view)) {
    if (one.kind !== 'call' || !isFunction(one.name)) continue;
    for (const inner of everyExpression(one.arguments)) {
      if (inner.kind === 'call' && isFunction(inner.name)) names.set(inner.name.start, inner.name);
    }
  }
  return [...names.values()].map((name) => found(NESTED, name));
};

const LISTED: ReadonlySet<string> = new Set([
  'contains',
  'startswith',
  'endswith',
  'substring',
  'tolower',
  'toupper',
]);

/** `in` has its own limit. */
const unlisted: Rule = (view): Finding[] => {
  return notListed(view, LISTED, new Set(['in'])).map((name) => {
    const message = `"${name.text}" is not in Business Central's list of filter expressions.`;
    return found(
      { code: 'bc-not-listed', severity: 'warning', message, source: EXPRESSIONS },
      name,
    );
  });
};

export const businessCentral: readonly Rule[] = [orFields, lambda, inList, nested, unlisted];
