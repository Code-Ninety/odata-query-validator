import type { Finding } from './finding.ts';
import { literalType } from './literals.ts';
import type { Expression, LiteralType } from './outline.ts';
import { quoted } from './words.ts';

type Literal = Expression & { readonly kind: 'literal' };

const NUMBERS = ['Int16', 'Int32', 'Int64', 'Byte', 'SByte', 'Decimal', 'Double', 'Single'];
/** For each kind of field: the value it takes, and what is left alone besides. */
type Takes = readonly [LiteralType, ...LiteralType[]];
const WANTED: ReadonlyMap<string, Takes> = new Map<string, Takes>([
  ['Edm.String', ['text']],
  ['Edm.Boolean', ['boolean']],
  ['Edm.Date', ['date', 'date-time']],
  ['Edm.DateTimeOffset', ['date-time', 'date']],
  ['Edm.Guid', ['guid']],
  ...NUMBERS.map((name): [string, Takes] => [`Edm.${name}`, ['number']]),
]);
const WORDS: Readonly<Partial<Record<LiteralType, string>>> = {
  text: 'a text in single quotes',
  boolean: 'true or false',
  date: 'a date such as 2026-01-31, without quotes',
  'date-time': 'a date and time such as 2026-01-31T10:00:00Z, without quotes',
  guid: 'a GUID without quotes',
  number: 'a number without quotes',
};

/** The value written the way the field takes it, where that is clear. */
function rewritten({ type, text }: Literal, wanted: LiteralType): string | undefined {
  if (wanted === 'text') return `'${text.replaceAll("'", "''")}'`;
  if (type !== 'text') return undefined;
  const inside = text.slice(1, -1);
  return literalType(inside) === wanted ? inside : undefined;
}

/** A field compared with a value of another kind. */
export function wrongType(field: string, type: string, value: Literal): Finding | undefined {
  const takes = WANTED.get(type);
  if (takes === undefined || value.type === 'null' || takes.includes(value.type)) return undefined;
  const [wanted] = takes;
  const message = `${quoted(field)} is ${type}. Compare it with ${WORDS[wanted] as string}.`;
  const { start, end } = value;
  const text = rewritten(value, wanted);
  const fix = text === undefined ? {} : { fix: { start, end, text } };
  return { severity: 'error', code: 'wrong-type', start, end, message, ...fix };
}
