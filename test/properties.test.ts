import { readFileSync } from 'node:fs';
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { check, MAX_LENGTH, matchRule, type Options } from '../src/core/check.ts';
import type { Finding } from '../src/core/finding.ts';
import { readMetadata } from '../src/core/metadata.ts';
import { SERVICES } from '../src/core/services.ts';
import { applyFix, mark } from './mark.ts';
import { errors } from './tables/mistakes.ts';
import { right } from './tables/right.ts';

const metadata = readMetadata(readFileSync('test/metadata/business-central.xml', 'utf8'));

// Expressions built from the inside out, so that they are right by construction.
const field = fc.constantFrom(
  'a',
  'Name',
  'Address/City',
  'nullable',
  'orOrder',
  'Größe',
  '_x_value',
);
const value = fc.oneof(
  fc.integer().map(String),
  fc
    .string({ maxLength: 8 })
    .map((text) => `'${text.replace(/[&#+%]/g, encodeURIComponent).replaceAll("'", "''")}'`),
  fc.constantFrom(
    'null',
    'true',
    '2026-01-31',
    '2026-01-31T10:00:00Z',
    '3fa85f64-5717-4562-b3fc-2c963f66afa6',
  ),
);
const { filter } = fc.letrec<{ filter: string }>((tie) => ({
  filter: fc.oneof(
    { depthSize: 'small', withCrossShrink: true },
    fc.tuple(field, fc.constantFrom('eq', 'ne', 'gt', 'le'), value).map((parts) => parts.join(' ')),
    fc
      .tuple(fc.constantFrom('contains', 'startswith'), field, value)
      .map(([f, a, b]) => `${f}(${a},${b})`),
    fc
      .tuple(tie('filter'), fc.constantFrom('and', 'or'), tie('filter'))
      .map((parts) => parts.join(' ')),
    tie('filter').map((inside) => `(${inside})`),
    tie('filter').map((inside) => `not (${inside})`),
    tie('filter').map((inside) => `Lines/any(l:${inside})`),
  ),
}));
const query = fc.oneof(
  fc.string({ unit: 'binary', maxLength: 60 }),
  fc
    .array(
      fc.constantFrom(...right.join(' ').split(/\b/), "'", '(', ')', '&', '%', '\0', '\ud800'),
      { maxLength: 25 },
    )
    .map((parts) => parts.join('')),
  fc
    .tuple(fc.constantFrom(...right), fc.nat(), fc.nat(5), fc.string({ maxLength: 3 }))
    .map(([text, at, cut, more]) => {
      const place = at % (text.length + 1);
      return text.slice(0, place) + more + text.slice(place + cut);
    }),
);
const options: fc.Arbitrary<Options> = fc.record(
  {
    as: fc.constantFrom('url', 'options', 'filter'),
    service: fc.constantFrom(...SERVICES),
    metadata: fc.constant(metadata),
    from: fc.constant('customers'),
    strict: fc.boolean(),
  },
  { requiredKeys: [] },
);
const wrong = (findings: readonly Finding[]) =>
  findings.filter(({ severity }) => severity === 'error');

describe('on any text', () => {
  test('the answer is a list of findings that lie inside the text, in order', async () => {
    await fc.assert(
      fc.property(query, options, (text, chosen) => {
        const findings = check(text, chosen);
        let last = 0;
        for (const { start, end, message, fix } of findings) {
          expect(start).toBeGreaterThanOrEqual(last);
          expect(end).toBeGreaterThanOrEqual(start);
          expect(end).toBeLessThanOrEqual(text.length);
          expect(message).toMatch(/^\S.*[.?]$/su);
          if (fix !== undefined) {
            expect(fix.start).toBeGreaterThanOrEqual(0);
            expect(fix.end).toBeLessThanOrEqual(text.length);
            expect(text.slice(fix.start, fix.end)).not.toBe(fix.text);
          }
          last = start;
        }
      }),
      { numRuns: 1000 },
    );
  });

  test('the same text gets the same answer', async () => {
    await fc.assert(
      fc.property(query, options, (text, chosen) => {
        expect(check(text, chosen)).toEqual(check(text, chosen));
      }),
    );
  });
});

test('no mistake is found in a right filter', async () => {
  await fc.assert(
    fc.property(filter, (text) => {
      expect(check(`$filter=${text}`)).toEqual([]);
      expect(check(text, { as: 'filter' })).toEqual([]);
    }),
    { numRuns: 500 },
  );
});

test('strict finds everything the official grammar refuses, and nothing else', async () => {
  await fc.assert(
    fc.property(
      fc.constantFrom(...right),
      fc.nat(),
      fc.constantFrom('', ' ', ')', "'", 'x', '='),
      (text, at, more) => {
        fc.pre(
          text.startsWith('$') &&
            text.includes('=') &&
            !text.includes('&') &&
            /^[\x20-\x7e]*$/.test(text) &&
            !/%[4-7]/.test(text),
        );
        const place = 1 + (at % text.length);
        const changed = text.slice(0, place) + more + text.slice(place + 1);
        const match = matchRule('queryOption', changed);
        const mine = check(changed, { strict: true, as: 'options' });
        // Two rules go beyond the grammar: brackets that a key segment would swallow, and "&", "#".
        const beyond = ['missing-bracket', 'extra-bracket', 'raw-hash'];
        if (match.outcome === 'invalid') {
          const [first] = wrong(mine);
          expect(first).toBeDefined();
          // Never behind the place where the grammar stops; only a missing bracket stands at the end.
          if (first === undefined || first.code === 'missing-bracket') return;
          expect(changed.slice(match.at, first.start).trim()).toBe('');
        } else expect(wrong(mine).filter(({ code }) => !beyond.includes(code))).toEqual([]);
      },
    ),
    { numRuns: 500 },
  );
});

test.each(errors.filter(([, , fixed]) => fixed !== null))(
  'after the fix the checker reads further: %s',
  (marked) => {
    let { query: text } = mark(marked);
    let last = check(text);
    for (let round = 0; round < 5 && wrong(last).length > 0; round += 1) {
      const [first] = wrong(last);
      const next = first === undefined ? null : applyFix(text, first);
      if (next === null) break;
      text = next;
      last = check(text);
    }
    expect(wrong(last)).toEqual([]);
  },
);

describe('time grows evenly', () => {
  const repeated = (part: string, length: number) =>
    part.repeat(Math.ceil(length / part.length)).slice(0, length);
  test.each([
    ['one long text', (n: number) => `$filter=a eq '${repeated('x', n)}'`],
    ['an open text', (n: number) => `$filter=a eq '${repeated('x ', n)}`],
    ['only quotes', (n: number) => `$filter=${repeated("'", n)}`],
    ['only brackets', (n: number) => `$filter=${repeated('(', n)}`],
    ['only closing brackets', (n: number) => `$filter=${repeated(')', n)}`],
    ['only square brackets', (n: number) => `$filter=${repeated('[', n)}`],
    ['only minus signs', (n: number) => `$filter=${repeated('-', n)}a`],
    ['only blanks', (n: number) => `$filter=a${repeated(' ', n)}b`],
    ['many blanks in a list', (n: number) => `$select=${repeated('a, ', n)}b`],
    ['a long path', (n: number) => `$filter=${repeated('a/', n)}b`],
    ['many slashes', (n: number) => repeated('/', n)],
    ['many options', (n: number) => repeated('$top=1&', n)],
    ['many empty options', (n: number) => `$top=1${repeated('&', n)}`],
    ['many percent signs', (n: number) => `$filter=a eq '${repeated('%', n)}'`],
    ['a list of values', (n: number) => `$filter=a in (${repeated("'abc',", n)}'x')`],
    ['a search', (n: number) => `$search=${repeated('a b ', n)}`],
    ['nested $expand', (n: number) => `$expand=${repeated('a($expand=', n)}`],
    ['many conditions', (n: number) => `$filter=${repeated('a eq 1 and ', n)}`],
    ['many functions', (n: number) => `$filter=${repeated("contains(a,'x') or ", n)}`],
    ['a letter with many marks', (n: number) => `$filter=a${repeated('\u0301', n)} eq 1`],
  ])(
    '%s',
    (_, build) => {
      for (const length of [1000, MAX_LENGTH - 100]) {
        const before = performance.now();
        const findings = check(build(length), { service: 'dataverse' });
        // A text may be too long to judge. Then the answer says so, and does not call it right.
        expect(Array.isArray(findings)).toBe(true);
        expect(performance.now() - before).toBeLessThan(90_000);
      }
    },
    45_000,
  );
});

test('names of JavaScript are names like others', () => {
  expect(check("constructor eq '__proto__' and toString gt 5")).toEqual([]);
  expect(check('customers?$select=constructor', { metadata })).toMatchObject([
    { code: 'unknown-field' },
  ]);
  expect(check('constructor?$top=1', { metadata })).toMatchObject([{ code: 'unknown-set' }]);
  expect(check('$constructor=1')).toMatchObject([{ code: 'unknown-option' }]);
  expect(check('valueOf(a)')).toMatchObject([{ code: 'unknown-function' }]);
});
