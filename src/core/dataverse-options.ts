import type { Finding } from './finding.ts';
import type { Option } from './outline.ts';
import { DV, found, key, type Limit, type Rule } from './service-rules.ts';
import { everyExpression } from './walk.ts';

function error(code: string, page: string, message: string): Limit {
  return { code, severity: 'error', message, source: `${DV}/${page}` };
}

/** Applies a limit to the name of every option that it is about. */
function onNames(limit: (option: Option, depth: number) => Limit | undefined): Rule {
  return ({ options }) => {
    return options.flatMap(({ option, depth }): Finding[] => {
      const wrong = limit(option, depth);
      return wrong === undefined ? [] : [found(wrong, option.name)];
    });
  };
}

const UNSUPPORTED: ReadonlySet<string> = new Set(['skip', 'search', 'format']);

const unsupported = onNames((option, depth) => {
  if (depth > 0 || !UNSUPPORTED.has(key(option))) return undefined;
  const message = `Dataverse does not take $${key(option)}.`;
  return error('dataverse-option', 'overview', message);
});

const upperCase = onNames(({ name }) => {
  if (!name.text.startsWith('$') || name.text === name.text.toLowerCase()) return undefined;
  const message = `Dataverse wants the names of options in lower case: ${name.text.toLowerCase()}.`;
  return error('dataverse-option-case', 'overview', message);
});

const compute = onNames((option) => {
  if (key(option) !== 'compute') return undefined;
  return error('dataverse-compute', 'select-columns', 'Dataverse does not take $compute.');
});

const NOT_IN_EXPAND: ReadonlySet<string> = new Set(['skip', 'count', 'search', 'levels']);

const inExpand = onNames((option, depth) => {
  const name = key(option);
  if (depth === 0 || !NOT_IN_EXPAND.has(name)) return undefined;
  const message = `Dataverse does not take $${name} inside $expand.`;
  return error('dataverse-expand-option', 'join-tables', message);
});

const nestedExpand = onNames((option, depth) => {
  const name = key(option);
  if (depth < 2 || !(name === 'top' || name === 'orderby')) return undefined;
  const message = `Dataverse does not take $${name} in a $expand inside a $expand.`;
  return error('dataverse-nested-expand', 'join-tables', message);
});

const ALIAS = error(
  'dataverse-alias-in-expand',
  'overview',
  'Dataverse does not take parameter aliases inside $expand. Write the value there.',
);

const aliasInExpand: Rule = ({ options }) => {
  const inside = options.flatMap(({ option, depth }) => (depth > 0 ? option.expressions : []));
  return [...everyExpression(inside)].flatMap((one) => {
    const [first] = one.kind === 'path' ? one.names : [];
    return first?.text.startsWith('@') === true ? [found(ALIAS, first)] : [];
  });
};

const MOST_EXPANDED = 15;
const COUNT = error(
  'dataverse-expand-count',
  'join-tables',
  `Dataverse takes at most ${MOST_EXPANDED} $expand options in one query.`,
);

const expandCount: Rule = ({ expanded }) => {
  const one = expanded[MOST_EXPANDED];
  return one === undefined ? [] : [found(COUNT, one.names[0] ?? { text: '', ...one })];
};

const ORDER = error(
  'dataverse-order-aggregate',
  'aggregate-data',
  'Dataverse does not sort by a value made with aggregate. Sort the results yourself.',
);

const orderAggregate: Rule = ({ options }) => {
  const made = new Set(
    options.flatMap(({ option }) => {
      return key(option) === 'apply' ? option.aliases.map(({ text }) => text) : [];
    }),
  );
  const sorted = options.flatMap(({ option }) => {
    return key(option) === 'orderby' ? option.expressions : [];
  });
  return sorted.flatMap((one) => {
    const [first] = one.kind === 'path' ? one.names : [];
    return first !== undefined && made.has(first.text) ? [found(ORDER, first)] : [];
  });
};

const MOST_CHARACTERS = 32_768;

const urlLength: Rule = ({ query }) => {
  if (query.length <= MOST_CHARACTERS) return [];
  const message = `Dataverse takes addresses of at most ${MOST_CHARACTERS} characters. Send the request inside $batch.`;
  const rest = { text: '', start: MOST_CHARACTERS, end: query.length };
  return [found(error('dataverse-url-length', 'overview', message), rest)];
};

export const dataverseOptions: readonly Rule[] = [
  unsupported,
  upperCase,
  compute,
  inExpand,
  nestedExpand,
  aliasInExpand,
  expandCount,
  orderAggregate,
  urlLength,
];
