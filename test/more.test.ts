import { describe, expect, test } from 'vitest';
import { compileGrammar } from '../src/core/abnf.ts';
import { check, matchRule } from '../src/core/check.ts';
import { match } from '../src/core/match.ts';
import { readMetadata } from '../src/core/metadata.ts';
import { createServer } from '../src/mcp/server.ts';
import { tools } from '../src/mcp/tools.ts';
import { chosenOptions } from '../src/options.ts';
import { show } from '../src/show.ts';

const codes = (query: string, options = {}) => check(query, options).map(({ code }) => code);
const many = Array(200).fill('a eq 1');

describe('long chains of conditions', () => {
  const chain = many.join(' and ');

  test.each([
    [`$filter=${chain}`],
    [`$filter=(${many.join(' or ')})`],
    [`$filter=b eq 2 and ( ${many.join(' or ')} )`],
    [chain],
  ])('is right: %#', (query) => {
    expect(codes(query)).toEqual([]);
  });

  test.each([
    [`$filter=${chain} and b > 1`],
    [`$filter=(${many.join(' or ')} or b > 1)`],
    [`b eq 2 and (${many.join(' or ')} or b > 1)`],
  ])('the mistake is found where it stands: %#', (query) => {
    expect(check(query)).toMatchObject([{ start: query.indexOf('>') }]);
  });
});

describe('what a caller writes', () => {
  const label = (name: string) => `--${name}`;

  test.each([
    [{ strict: 1 }, '--strict'],
    [{ metadata: 5 }, '--metadata must be a string'],
    [{ from: 'a' }, '--from needs --metadata'],
  ])('is refused with words: %j', (given, words) => {
    expect(() => chosenOptions(given, label)).toThrow(words);
  });
});

test('a long query is cut at both sides of the mistake', () => {
  const query = `${'a'.repeat(200)}>${'b'.repeat(200)}`;
  const [line = '', marks = ''] = show(query, {
    severity: 'error',
    code: 'x',
    start: 200,
    end: 201,
    message: 'Here.',
  }).split('\n');
  expect(line).toHaveLength(120);
  expect([line.at(0), line.at(-1), line[marks.indexOf('^')]]).toEqual(['…', '…', '>']);
});

describe('a $metadata file that is no XML', () => {
  const inside = (text: string) => `<Edmx>${text}</Edmx>`;

  test.each([
    ['<Edmx', 'broken'],
    ['< a>', 'no name'],
    ['<Edmx/><Edmx/>', 'second root'],
    ['<html/>', 'not a $metadata'],
    [inside('<a b></a>'), 'no value'],
    [inside('<a b=1></a>'), 'no quotes'],
    [inside('<a b="1></a>'), 'not closed'],
    [inside('<a b="<"/>'), 'inside an attribute'],
    [inside('<a b="1" b="2"/>'), 'twice'],
    [inside('<a b="1"c="2"/>'), 'broken'],
    [inside('<a ="1"/>'), 'broken'],
    [inside('<a></b>'), 'do not fit'],
    [inside('&nothing;'), 'not a reference'],
    [inside('&#0;'), 'not a reference'],
    [inside('&'), 'not a reference'],
    [inside('<!-- open'), 'not closed'],
    [inside('<![CDATA[ open'), 'not closed'],
    [inside('<? open'), 'not closed'],
    ['<!DOCTYPE a><Edmx/>', 'not accepted'],
    ['text<Edmx/>', 'outside the document'],
    ['<Edmx>', 'too early'],
    ['', 'too early'],
  ])('%j', (xml, words) => {
    expect(() => readMetadata(xml)).toThrow(words);
  });

  test('references, comments and CDATA are read over', () => {
    const xml = `\uFEFF<?xml version="1.0"?><!-- c -->${inside('&#65;&#x42;&amp;<![CDATA[<]]>')}\n`;
    expect(readMetadata(xml).sets.size).toBe(0);
  });
});

describe('odd but possible queries', () => {
  test.each([
    ['$expand=a($levels=2)'],
    ['$expand=a($filter=b eq 1;$orderby=c desc,d asc;$top=1)'],
    ['$expand=a/$ref,b/$count'],
    ['$compute=a mul 2 as double,b add 1 as next'],
    ['$apply=filter(a eq 1)/groupby((b),aggregate(c with sum as total))&$orderby=total'],
    ['$apply=groupby((b))'],
    ['$orderby=a,b desc'],
    ['$filter=a eq %27x%27'],
  ])('is read for a service: %s', (query) => {
    expect(codes(query, { service: 'business-central' }).every((code) => code !== 'syntax')).toBe(
      true,
    );
  });
});

describe('names behind calls, keys and lambdas', () => {
  const metadata = readMetadata(
    '<Edmx><DataServices><Schema Namespace="N"><EntityType Name="c"><Property Name="name" Type="Edm.String"/><NavigationProperty Name="lines" Type="Collection(N.c)"/></EntityType><EntityContainer Name="C"><EntitySet Name="cs" EntityType="N.c"/></EntityContainer></Schema></DataServices></Edmx>',
  );

  test.each([
    ["$filter=cast(name,Edm.String)/length(name) eq 'x'"],
    ['$filter=lines/any() and lines(1)/name eq null'],
    ['$filter=$root/cs(1)/name eq name'],
    ['$filter=name eq %27x%C3%27'],
    ['$filter=%C3%28 eq 1'],
    ['$filter=lines/$count($filter=name eq null) gt 1'],
    ['$filter=name eq null and lines/all(l:l/name eq $it/name)'],
    ['$orderby=lines/$count desc&$select=name/$value'],
  ])('are looked at: %s', (query) => {
    const findings = check(query, { metadata, from: 'cs', service: 'dataverse' });
    expect(findings.every(({ start, end }) => start <= end && end <= query.length)).toBe(true);
  });
});

describe('seldom met', () => {
  test('a grammar in binary and decimal, and brackets that do not fit', () => {
    const grammar = compileGrammar(['a = %b1000001 %d66 ""']);
    expect(match(grammar, 'a', 'AB').outcome).toBe('valid');
    expect(() => compileGrammar(['a = "x" )'])).toThrow(SyntaxError);
    expect(matchRule('queryOption', '$top=1', { nothing: ['x'] }).outcome).toBe('valid');
  });

  test.each([
    ['$filter=a eq\n1'],
    ['$filter=a\neq 1'],
    ['$filter=a eq 1\n'],
    ['$select=a,\nb'],
    ['?'],
    ['&&'],
    [`$filter=substringof('${'x'.repeat(80)}',Name)`],
    ['$inlinecount=none'],
    ['$filter=length(a,b) eq 1'],
    ['$filter=round() eq 1'],
    ["$filter=concat(a) eq 'x'"],
    ['$filter=a eq 1 and'],
    ['$filter=a/'],
    ['$filter=(a eq 1'],
    [`$filter=${'x'.repeat(70)}y(a)`],
    ['$compute=a as'],
    ['$apply=aggregate(a with sum as )'],
    ['$expand=a($filter=)'],
    ['$expand=,'],
    ["$filter=a eq 'x'&$top=1'"],
  ])('gets an answer: %j', (query) => {
    for (const service of ['business-central', 'dataverse'] as const) {
      const findings = check(query, { service });
      expect(findings.every(({ start, end }) => start <= end && end <= query.length)).toBe(true);
    }
  });

  test('an older MCP client lists and calls the tool', () => {
    const answer = createServer({ name: 'test', version: '1', tools });
    answer({ id: 1, method: 'initialize', params: {} });
    expect(answer({ id: 2, method: 'tools/list' })).toHaveProperty('result.tools');
    const params = { name: 'check_odata_query', arguments: { query: '$top=1' } };
    expect(answer({ id: 3, method: 'tools/call', params })).toHaveProperty(
      'result.structuredContent.valid',
      true,
    );
  });
});

test.each(['$filter=Items/any(', 'a/all(', '$expand=a($filter=b/any('])(
  'a query that stops inside a lambda is answered: %s',
  (query) => {
    expect(check(query, { service: 'dataverse' }).length).toBeGreaterThan(0);
  },
);
