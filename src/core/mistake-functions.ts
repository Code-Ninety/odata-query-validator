import { type Context, error, type Family, findBare } from './context.ts';
import { FUNCTIONS } from './functions.ts';
import { innerOptions } from './nested.ts';
import { nearest } from './suggest.ts';
import { quoted } from './words.ts';

/** A name in front of a bracket that is not part of a path or of a longer name. */
const CALL = /(?<![\w./$@])[A-Za-z_]\w*(?=\()/;
const NOT_CALLS = /^(?:and|or|not|in|eq|ne|gt|ge|lt|le|has|add|sub|mul|div|mod|any|all)$/i;
/** Only in these do functions stand. */
const WITH_EXPRESSIONS: ReadonlySet<string> = new Set(['', 'filter', 'orderby', 'compute']);

export const unknownFunction: Family = (context) => {
  if (context.piece.rule !== inExpression(context)) return undefined;
  // In $expand and $select, functions stand only in the values of the options in brackets.
  const inner = WITH_EXPRESSIONS.has(context.option)
    ? undefined
    : innerOptions(context).filter(({ name }) => WITH_EXPRESSIONS.has(name));
  const found = findBare(context, CALL, ({ 0: name, index }) => {
    if (index > context.next || NOT_CALLS.test(name) || FUNCTIONS.has(name.toLowerCase())) {
      return false;
    }
    return inner === undefined || inner.some((one) => one.valueFrom <= index && index < one.to);
  });
  if (found === undefined) return undefined;
  const [name] = found;
  const meant = nearest(name, FUNCTIONS.keys());
  const advice = meant === undefined ? '' : ` Did you mean "${meant}"?`;
  const message = `OData has no function ${quoted(name)}.${advice || ' Look for it in the list of the service.'}`;
  const place: [number, number] = [found.index, found.index + name.length];
  return error(context, 'unknown-function', place, message, { text: meant });
};

/** A path has keys in brackets, not functions. */
function inExpression({ piece }: Context): string {
  return piece.rule === 'boolCommonExpr' ? 'boolCommonExpr' : 'queryOption';
}

interface Arguments {
  /** The places of the commas between the values. */
  readonly commas: number[];
  readonly close: number;
  readonly count: number;
}

function closed(inside: string, commas: number[], close: number): Arguments {
  return { commas, close, count: inside.trim() === '' ? 0 : commas.length + 1 };
}

/** The values in the brackets that open at `open`, or nothing when they are never closed. */
function argumentsAt({ bare, to }: Context, open: number): Arguments | undefined {
  const commas: number[] = [];
  let depth = 0;
  for (let place = open; place < to; place += 1) {
    const character = bare.charAt(place);
    if (character === '(' || character === '[') depth += 1;
    else if (character === ')' || character === ']') {
      depth -= 1;
      if (depth > 0) continue;
      return closed(bare.slice(open + 1, place), commas, place);
    } else if (character === ',' && depth === 1) commas.push(place);
  }
  return undefined;
}

export const functionArguments: Family = (context) => {
  if (context.piece.rule !== inExpression(context)) return undefined;
  let place = -1;
  let takes: readonly [number, number] = [0, 0];
  const found = findBare(context, CALL, ({ 0: name, index }) => {
    const limits = FUNCTIONS.get(name.toLowerCase());
    if (limits === undefined || index > context.next) return false;
    const values = argumentsAt(context, index + name.length);
    if (values === undefined) return false;
    const [fewest, most] = limits;
    if (values.count >= fewest && values.count <= most) return false;
    place = values.count < fewest ? values.close : (values.commas[most - 1] ?? values.close);
    takes = limits;
    return true;
  });
  if (found === undefined) return undefined;
  const [fewest, most] = takes;
  const count = fewest === most ? String(fewest) : `${fewest} to ${most}`;
  const message = `${found[0]} takes ${count} ${most === 1 ? 'value' : 'values'}.`;
  return error(context, 'function-arguments', [place, place + 1], message);
};

/** `any` and `all` whose bracket does not begin with a name and a colon. */
const LAMBDA = /(?<=\/)(any|all)\((?!\s*\))(?!\s*[\p{L}_][\p{L}\p{N}_]*\s*(?::|%3A))/iu;
const ARROW = /^\s{0,20}[A-Za-z_]\w{0,60}\s{0,20}(=>|->)/;

export const lambdaVariable: Family = (context) => {
  const found = findBare(context, LAMBDA);
  if (found === undefined) return undefined;
  const [opened, name = ''] = found;
  const inside = found.index + opened.length;
  if (inside > context.cursor) return undefined;
  const message = `"${name}" needs a name for one entry and a colon, such as ${name}(x:x/Quantity gt 5).`;
  const arrow = ARROW.exec(context.bare.slice(inside, inside + 120));
  if (arrow === null) return error(context, 'lambda-variable', [inside, inside], message);
  const end = inside + arrow[0].length;
  return error(context, 'lambda-variable', [end - 2, end], message, { text: ':' });
};
