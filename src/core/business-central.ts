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
import { everyExpression, inside } from './walk.ts';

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
  message: 'Business Central takes "in" only with $schemaversion=2.1 or later.',
  source: EXPRESSIONS,
};
const NESTED: Limit = {
  code: 'bc-nested-function',
  severity: 'warning',
  message:
    'Business Central takes a function inside a function only with $schemaversion=2.1 or later.',
  source: EXPRESSIONS,
};

/** A field is the same with and without `$it`. What stands behind an alias is not known here. */
function fieldOf(one: Expression): string | undefined {
  if (one.kind !== 'path' || one.lambda !== undefined) return undefined;
  const names = one.names.map(({ text }) => text);
  if (names[0] === '$it') names.shift();
  return names.length === 0 || names[0]?.startsWith('@') === true ? undefined : names.join('/');
}

/** The first `or`, from the left, that joins two fields. */
function firstOr(filter: Expression): Name | undefined {
  // From the end, so that what stands inside an expression is known before the expression.
  const fields = new Map<Expression, { readonly one: string; readonly several: boolean }>();
  let first: Name | undefined;
  for (const one of [...everyExpression([filter])].reverse()) {
    const own = fieldOf(one);
    const known = inside(one).flatMap((part) => fields.get(part) ?? []);
    const names = own === undefined ? known.map((part) => part.one) : [own];
    const [name] = names;
    const inner = known.some(({ several }) => several);
    const several = inner || names.some((other) => other !== name);
    if (name !== undefined) fields.set(one, { one: name, several });
    if (one.kind === 'binary' && one.operator.text.toLowerCase() === 'or' && several) {
      // An "or" further inside says it more exactly.
      if (first === undefined || !holds(one, first)) first = one.operator;
    }
  }
  return first;
}

function holds({ start, end }: Expression, name: Name): boolean {
  return start <= name.start && name.end <= end;
}

/** Only one such `or` of each filter is named. */
const orFields: Rule = (view) => {
  return filters(view).flatMap((filter) => {
    const first = firstOr(filter);
    return first === undefined ? [] : [found(OR_FIELDS, first)];
  });
};

const lambda: Rule = (view) => {
  return inFilters(view).flatMap((one) => {
    return one.kind === 'path' && one.lambda !== undefined
      ? [found(LAMBDA, one.lambda.operator)]
      : [];
  });
};

const VERSION = /^(\d{1,3})\.(\d{1,3})$/;

/** Version 2.1 of the schema, or a later one. */
function newSchema({ options }: View): boolean {
  return options.some(({ option }) => {
    const [, major, minor] = VERSION.exec(option.value) ?? [];
    return key(option) === 'schemaversion' && Number(major) * 1000 + Number(minor) >= 2001;
  });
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
