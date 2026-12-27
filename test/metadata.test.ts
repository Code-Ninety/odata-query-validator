import { readFileSync } from 'node:fs';
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { readMetadata } from '../src/core/metadata.ts';

const file = (name: string) => readFileSync(`test/metadata/${name}.xml`, 'utf8');
const wrap = (inside: string) =>
  `<edmx:Edmx xmlns:edmx="e"><edmx:DataServices><Schema Namespace="N" Alias="A">${inside}</Schema></edmx:DataServices></edmx:Edmx>`;

describe('what is read', () => {
  test('sets, types and members', () => {
    const { sets, types } = readMetadata(file('business-central'));
    expect([...sets]).toEqual([
      ['companies', 'Microsoft.NAV.company'],
      ['customers', 'Microsoft.NAV.customer'],
      ['salesOrders', 'Microsoft.NAV.salesOrder'],
      ['me', 'Microsoft.NAV.customer'],
    ]);
    const customer = types.get('Microsoft.NAV.customer');
    expect(customer?.open).toBe(false);
    expect(customer?.members.get('balanceDue')).toEqual({
      kind: 'property',
      type: 'Edm.Decimal',
      collection: false,
    });
    expect(customer?.members.get('salesOrders')).toEqual({
      kind: 'navigation',
      type: 'Microsoft.NAV.salesOrder',
      collection: true,
    });
    expect(customer?.members.get('blocked')?.type).toBe('Microsoft.NAV.customerBlocked');
  });

  test('inherited members, whatever stands first', () => {
    const { types } = readMetadata(file('dataverse'));
    expect([...(types.get('Microsoft.Dynamics.CRM.account')?.members.keys() ?? [])]).toContain(
      'createdon',
    );
    expect(types.get('Microsoft.Dynamics.CRM.expando')?.open).toBe(true);
  });

  test('complex types, other prefixes, single quotes, character references', () => {
    const xml = `<x:Edmx xmlns:x='e' xmlns:y='f'><x:DataServices><y:Schema Namespace='N'>
      <y:ComplexType Name='T'><y:Property Name='a&#x62;&amp;' Type='Edm.String'/></y:ComplexType>
      </y:Schema></x:DataServices></x:Edmx>`;
    expect([...(readMetadata(xml).types.get('N.T')?.members.keys() ?? [])]).toEqual(['ab&']);
  });

  test('comments, CDATA and annotations are passed over', () => {
    const xml = wrap(
      '<!-- <EntityType Name="No"/> --><Annotation><String><![CDATA[<EntityType Name="No"/>]]></String></Annotation><EntityType Name="Yes"/>',
    );
    expect([...readMetadata(xml).types.keys()]).toEqual(['N.Yes']);
  });
});

describe('hostile documents', () => {
  test('entities are refused, never expanded', () => {
    const bomb = `<!DOCTYPE x [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;&a;">]>${wrap('')}`;
    expect(() => readMetadata(bomb)).toThrow(/line 1.*document type/i);
    const outside = `<!DOCTYPE x SYSTEM "file:///etc/passwd">${wrap('')}`;
    expect(() => readMetadata(outside)).toThrow(SyntaxError);
    expect(() => readMetadata(wrap('<EntityType Name="&secret;"/>'))).toThrow(/&secret;/);
  });

  test.each([
    ['nothing', ''],
    ['no XML', 'hello'],
    ['JSON', '{"$Version": "4.0"}'],
    ['a sign-in page', '<!doctype html><html><body>Sign in</body></html>'],
    ['another document', '<a/>'],
    ['cut off', wrap('').slice(0, -12)],
    ['crossed tags', wrap('<EntityType Name="a"></Wrong>')],
    ['an attribute twice', wrap('<EntityType Name="a" Name="b"/>')],
    ['an open attribute', wrap('<EntityType Name="a/>')],
    ['a second root', `${wrap('')}<a/>`],
  ])('%s is refused with its place', (_, xml) => {
    expect(() => readMetadata(xml)).toThrow(SyntaxError);
    expect(() => readMetadata(xml)).toThrow(/line \d+, column \d+/i);
  });

  test('names of JavaScript are names like others', () => {
    const { types } = readMetadata(
      wrap(
        '<EntityType Name="constructor"><Property Name="__proto__" Type="Edm.String"/></EntityType>',
      ),
    );
    expect(types.get('N.constructor')?.members.has('__proto__')).toBe(true);
    expect(types.has('constructor')).toBe(false);
  });

  test('types that inherit from each other in a circle do not hang', () => {
    const xml = wrap(
      '<EntityType Name="a" BaseType="N.b"/><EntityType Name="b" BaseType="A.a"><Property Name="p" Type="Edm.Date"/></EntityType>',
    );
    expect(readMetadata(xml).types.get('N.a')?.members.has('p')).toBe(true);
  });

  test('deep nesting does not crash', () => {
    const deep = wrap(`${'<Annotation>'.repeat(100_000)}${'</Annotation>'.repeat(100_000)}`);
    expect(() => {
      try {
        readMetadata(deep);
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
      }
    }).not.toThrow();
  });

  test('twenty thousand types are read within two seconds', () => {
    const type = (n: number) =>
      `<EntityType Name="t${n}" BaseType="N.t${n - 1}"><Property Name="p${n % 50}" Type="Edm.String"/></EntityType>`;
    const xml = wrap(
      Array.from({ length: 20_000 }, (_, n) => type(n % 50 === 0 ? n + 1e6 : n)).join(''),
    );
    const before = performance.now();
    expect(readMetadata(xml).types.size).toBe(20_000);
    expect(performance.now() - before).toBeLessThan(2000);
  });

  test('any text gives a description or a SyntaxError', async () => {
    const part = fc.constantFrom(
      '<',
      '>',
      '/',
      '"',
      '&',
      ';',
      '=',
      ' ',
      'a',
      '<!--',
      '-->',
      '<![CDATA[',
      ']]>',
      '<?',
      '?>',
      '<Schema',
      ' Name="a"',
      '&#x;',
      '&#1114112;',
    );
    await fc.assert(
      fc.property(fc.array(part), (parts) => {
        try {
          readMetadata(parts.join(''));
        } catch (error) {
          expect(error).toBeInstanceOf(SyntaxError);
        }
      }),
    );
  });
});

describe('a document that would cost too much', () => {
  const types = (count: number, one: (index: number) => string) =>
    `<Edmx><DataServices><Schema Namespace="N">${Array.from({ length: count }, (_, i) => one(i)).join('')}</Schema></DataServices></Edmx>`;

  test('a long line of base types is refused, not copied until the memory is full', () => {
    const xml = types(
      5000,
      (i) =>
        `<EntityType Name="t${i}" BaseType="N.t${i + 1}"><Property Name="p${i}" Type="Edm.String"/></EntityType>`,
    );
    expect(() => readMetadata(xml)).toThrow(RangeError);
  });
});

test('a description of OData 2 or 3 is refused with words', () => {
  const xml = (version: string) =>
    `<edmx:Edmx Version="${version}"><edmx:DataServices/></edmx:Edmx>`;
  expect(() => readMetadata(xml('1.0'))).toThrow('OData 2 or 3');
  expect(readMetadata(xml('4.0')).sets.size).toBe(0);
});

test('elements that name nothing, or something else, are passed over', () => {
  const { sets, imports, types } = readMetadata(`<Edmx><DataServices><Schema>
    <EntityType><Property Name="lost" Type="Edm.String"/></EntityType>
    <EntityType Name="c"><Property Type="Edm.String"/><Key Name="k"><PropertyRef Name="r"/></Key>
      <Property Name="a"/><Annotation Name="b" Type="Edm.String"/></EntityType>
    <Term Name="t" Type="Edm.String"/><EnumType Name="e"><Member Name="m"/></EnumType>
    <ComplexType Name="f"><Property Name="g" Type="Collection(.c)"/></ComplexType>
    <EntityContainer><EntitySet EntityType="x"/><EntitySet Name="none"/><Singleton Name="me" Type=".c"/>
      <Other Name="o" EntityType="x"/><FunctionImport/><FunctionImport Name="call" Function="x"/>
      <EntitySet Name="cs" EntityType=".c"/></EntityContainer>
  </Schema></DataServices></Edmx>`);
  expect([...sets]).toEqual([
    ['me', '.c'],
    ['cs', '.c'],
  ]);
  expect([...imports]).toEqual(['call']);
  expect([...types.keys()]).toEqual(['.c', '.f']);
  expect([...(types.get('.c')?.members ?? [])]).toEqual([
    ['a', { kind: 'property', type: '', collection: false }],
  ]);
  expect(types.get('.f')?.members.get('g')).toEqual({
    kind: 'property',
    type: '.c',
    collection: true,
  });
});

test('a type is as open as its base type, and circles end', () => {
  const { types } = readMetadata(`<Edmx><DataServices><Schema Namespace="N">
    <EntityType Name="b" BaseType="N.a"><Property Name="y" Type="Edm.String"/></EntityType>
    <EntityType Name="a" OpenType="true"><Property Name="x" Type="Edm.String"/></EntityType>
    <EntityType Name="p" BaseType="N.q"/><EntityType Name="q" BaseType="N.p"/><EntityType Name="z" BaseType="N.lost"/>
  </Schema></DataServices></Edmx>`);
  expect(types.get('N.b')).toMatchObject({ name: 'N.b', open: true });
  expect([...(types.get('N.b')?.members.keys() ?? [])]).toEqual(['x', 'y']);
  expect(types.get('N.p')).toMatchObject({ open: false });
  expect(types.get('N.z')?.members.size).toBe(0);
});

test('XML is read as it may be written', () => {
  const inside = ` <Schema Namespace = "a&amp;&lt;&gt;&quot;&apos;&#x10FFFF;"  ><EntityType Name='t' ></EntityType >
    </Schema>`;
  const { types } = readMetadata(`\uFEFF<Edmx\n>${inside}</Edmx>`);
  expect([...types.keys()]).toEqual([`a&<>"'\u{10ffff}.t`]);
});

test.each([
  ['<Edmx>\n  <a b="x&no;"/></Edmx>', 'line 2, column 10: &no;'],
  ['<Edmx>&#x110000;</Edmx>', 'line 1, column 7: &#x110000;'],
  [`<${'a'.repeat(50)}>`, `begins with <${'a'.repeat(40)}>.`],
])('%s: %s', (xml, words) => {
  expect(() => readMetadata(xml)).toThrow(words);
});
