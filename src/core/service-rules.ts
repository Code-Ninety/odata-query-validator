import type { Finding } from './finding.ts';
import { FUNCTIONS } from './functions.ts';
import type { Expression, Item, Name, Option } from './outline.ts';
import { everyExpression } from './walk.ts';

const LEARN = 'https://learn.microsoft.com/en-us';
export const BC = `${LEARN}/dynamics365/business-central/dev-itpro/webservices`;
export const DV = `${LEARN}/power-apps/developer/data-platform/webapi/query`;

const DOLLAR = /^\$/;

export function key({ name }: Option): string {
  return name.text.replace(DOLLAR, '').toLowerCase();
}

/** An option with the number of $expand brackets around it. */
export interface Placed {
  readonly option: Option;
  readonly depth: number;
}

export interface View {
  readonly query: string;
  /** Every option, those inside $expand too. */
  readonly options: readonly Placed[];
  /** Every item of every $expand, in the order of the query. */
  readonly expanded: readonly Item[];
}

export type Rule = (view: View) => Finding[];

export function viewOf(query: string, top: readonly Option[]): View {
  const options: Placed[] = [];
  const expanded: Item[] = [];
  const waiting: Placed[] = top.map((option) => ({ option, depth: 0 }));
  for (let index = 0; index < waiting.length; index += 1) {
    const placed = waiting[index] as Placed;
    options.push(placed);
    const { option, depth } = placed;
    if (key(option) === 'expand') expanded.push(...option.items);
    for (const item of option.items) {
      waiting.push(...item.options.map((inner) => ({ option: inner, depth: depth + 1 })));
    }
  }
  expanded.sort((a, b) => a.start - b.start);
  return { query, options, expanded };
}

/** A $filter, also one inside $expand, or a filter on its own. */
export function isFilter(option: Option): boolean {
  return key(option) === 'filter' || option.name.text === '';
}

export function filters({ options }: View): Expression[] {
  return options.flatMap(({ option }) => (isFilter(option) ? [...option.expressions] : []));
}

/** Every expression of every filter. */
export function inFilters(view: View): Expression[] {
  return [...everyExpression(filters(view))];
}

export interface Limit {
  readonly code: string;
  readonly severity: 'error' | 'warning';
  readonly message: string;
  readonly source: string;
}

export function found({ code, severity, message, source }: Limit, { start, end }: Name): Finding {
  return { severity, code, start, end, message, source };
}

const ARITHMETIC: ReadonlySet<string> = new Set([
  'add',
  'sub',
  'mul',
  'div',
  'divby',
  'mod',
  'has',
]);

/** Operators and built-in functions of the filters that a service's page does not list. */
export function notListed(
  view: View,
  functions: ReadonlySet<string>,
  operators: ReadonlySet<string>,
): Name[] {
  return inFilters(view).flatMap((expression) => {
    if (expression.kind === 'binary') {
      const operator = expression.operator.text.toLowerCase();
      const listed = !(ARITHMETIC.has(operator) || operator === 'in') || operators.has(operator);
      return listed ? [] : [expression.operator];
    }
    if (expression.kind !== 'call') return [];
    const name = expression.name.text.toLowerCase();
    return FUNCTIONS.has(name) && !functions.has(name) ? [expression.name] : [];
  });
}
