import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { check } from '../src/core/check.ts';
import { readMetadata } from '../src/core/metadata.ts';
import { applyFix, mark, show } from './mark.ts';
import type { Row } from './tables/mistakes.ts';

const read = (name: string) => readMetadata(readFileSync(`test/metadata/${name}.xml`, 'utf8'));
const businessCentral = read('business-central');
const dataverse = read('dataverse');

const table = (metadata: typeof dataverse, rows: readonly Row[]) =>
  test.each(rows)('%s: %s', (marked, code, fixed) => {
    const { query } = mark(marked);
    const [found, ...others] = check(query, { metadata });
    expect(others).toEqual([]);
    expect(found).toMatchObject({ severity: 'error', code });
    if (found === undefined) return;
    expect(show(query, found)).toBe(marked);
    expect(applyFix(query, found)).toBe(fixed);
  });

describe('Business Central', () => {
  table(businessCentral, [
    [
      "customers?$filter=«displayname» eq 'x'",
      'unknown-field',
      "customers?$filter=displayName eq 'x'",
    ],
    ['customers?$filter=«balanceDu» gt 5', 'unknown-field', 'customers?$filter=balanceDue gt 5'],
    ['customers?$filter=«colour» eq 5', 'unknown-field', null],
    [
      'customers?$select=number,«diplayName»',
      'unknown-field',
      'customers?$select=number,displayName',
    ],
    [
      'customers?$orderby=number,«nummber» desc',
      'unknown-field',
      'customers?$orderby=number,number desc',
    ],
    [
      "customers?$filter=contains(«Number»,'x')",
      'unknown-field',
      "customers?$filter=contains(number,'x')",
    ],
    ['«customer»?$top=1', 'unknown-set', 'customers?$top=1'],
    ['«vendors»?$top=1', 'unknown-set', null],
    ['customers?$expand=«salesOrder»', 'unknown-field', 'customers?$expand=salesOrders'],
    ['customers?$expand=«number»', 'not-a-relation', null],
    ['customers?$expand=salesOrders($select=«number»)', 'unknown-field', null],
    [
      'customers?$expand=salesOrders($filter=customer/«numbr» eq null)',
      'unknown-field',
      'customers?$expand=salesOrders($filter=customer/number eq null)',
    ],
    [
      'customers?$filter=salesOrders/any(o:o/«totl» gt 5)',
      'unknown-field',
      'customers?$filter=salesOrders/any(o:o/total gt 5)',
    ],
    ["customers?$filter=«number»/any(o:o eq 'x')", 'not-a-collection', null],
    ['customers?$filter=«salesOrders»/total gt 5', 'needs-any', null],
    [
      'customers(3fa85f64-5717-4562-b3fc-2c963f66afa6)/salesOrders?$select=«displayName»',
      'unknown-field',
      null,
    ],
    ['me?$select=«nr»', 'unknown-field', null],
    [
      'https://api.businesscentral.dynamics.com/v2.0/t/Production/api/v2.0/companies(3fa85f64-5717-4562-b3fc-2c963f66afa6)/customers?$select=«Id»',
      'unknown-field',
      'https://api.businesscentral.dynamics.com/v2.0/t/Production/api/v2.0/companies(3fa85f64-5717-4562-b3fc-2c963f66afa6)/customers?$select=id',
    ],
    // Values that do not fit the field
    [
      "customers?$filter=balanceDue gt «'1000'»",
      'wrong-type',
      'customers?$filter=balanceDue gt 1000',
    ],
    ['customers?$filter=number eq «10000»', 'wrong-type', "customers?$filter=number eq '10000'"],
    ["customers?$filter=«'10'» lt balanceDue", 'wrong-type', 'customers?$filter=10 lt balanceDue'],
    ["customers?$filter=balanceDue gt «'much'»", 'wrong-type', null],
    [
      "customers?$filter=lastModifiedDateTime gt «'2026-01-01T00:00:00Z'»",
      'wrong-type',
      'customers?$filter=lastModifiedDateTime gt 2026-01-01T00:00:00Z',
    ],
    [
      "salesOrders?$filter=fullyShipped eq «'true'»",
      'wrong-type',
      'salesOrders?$filter=fullyShipped eq true',
    ],
    [
      "salesOrders?$filter=orderDate eq «'2026-01-31'»",
      'wrong-type',
      'salesOrders?$filter=orderDate eq 2026-01-31',
    ],
    [
      "customers?$filter=id eq «'3fa85f64-5717-4562-b3fc-2c963f66afa6'»",
      'wrong-type',
      'customers?$filter=id eq 3fa85f64-5717-4562-b3fc-2c963f66afa6',
    ],
  ]);

  test.each([
    "customers?$filter=displayName eq 'x' and balanceDue gt 5 and blocked eq 'All'",
    'customers?$filter=salesOrders/$count gt 3 and salesOrders/any()',
    'customers?$filter=salesOrders/any(o:o/total gt 5 and $it/balanceDue gt o/total)',
    'customers?$filter=balanceDue eq null and lastModifiedDateTime gt 2026-01-01',
    'customers?$compute=balanceDue mul 2 as twice&$filter=twice gt 5&$orderby=twice',
    'customers?$apply=groupby((blocked),aggregate(balanceDue with sum as total))&$orderby=total',
    'customers?$filter=length(displayName) gt 5 and year(lastModifiedDateTime) eq 2026',
    'customers?$filter=@p eq number&@p=displayName',
    'customers?$select=*,number&$expand=salesOrders($expand=customer;$select=total),*',
    'customers/$count?$filter=balanceDue gt 5',
    'salesOrders?$expand=customer($select=Microsoft.NAV.customer/number)',
    '$metadata',
  ])('right: %s', (query) => {
    expect(check(query, { metadata: businessCentral })).toEqual([]);
  });
});

describe('Dataverse', () => {
  table(dataverse, [
    ['accounts?$select=«Name»', 'unknown-field', 'accounts?$select=name'],
    [
      'accounts?$filter=primarycontactid/«fullnme» eq null',
      'unknown-field',
      'accounts?$filter=primarycontactid/fullname eq null',
    ],
    ['accounts?$expand=«primarycontact»', 'unknown-field', 'accounts?$expand=primarycontactid'],
  ]);
  test.each([
    'accounts?$filter=createdon gt 2026-01-01T00:00:00Z and _primarycontactid_value ne null',
    "accounts?$filter=Microsoft.Dynamics.CRM.LastXDays(PropertyName='createdon',PropertyValue=7)",
    'accounts?$expand=primarycontactid($select=fullname),contact_customer_accounts/$ref',
    "expandos?$filter=anything eq 'x'",
  ])('right: %s', (query) => {
    expect(check(query, { metadata: dataverse })).toEqual([]);
  });
});

describe('a query without a path', () => {
  test('needs to be told where it belongs', () => {
    expect(check('$select=nme', { metadata: dataverse })).toMatchObject([
      { severity: 'warning', code: 'names-not-checked', start: 0, end: 0 },
    ]);
    expect(check('$select=nme', { metadata: dataverse, from: 'accounts' })).toMatchObject([
      { severity: 'error', code: 'unknown-field', start: 8, end: 11 },
    ]);
    expect(check("nme eq 'x'", { metadata: dataverse, from: 'accounts' })).toMatchObject([
      { code: 'unknown-field', start: 0, end: 3 },
    ]);
  });

  test('refuses a set the service does not have', () => {
    expect(() => check('$top=1', { metadata: dataverse, from: 'toString' })).toThrow(RangeError);
  });
});

test('names are looked up only when the grammar takes the query', () => {
  const codes = check("customers?$filter=nme = 'x'", { metadata: businessCentral }).map(
    ({ code }) => code,
  );
  expect(codes).toEqual(['symbol-operator']);
});

describe('names that are no sets', () => {
  const metadata = readMetadata(
    `<Edmx Version="4.01"><DataServices><Schema Namespace="N" Alias="A">
      <EntityType Name="c"><Property Name="name" Type="Edm.String"/><Property Name="tags" Type="Collection(Edm.String)"/>
        <NavigationProperty Name="one" Type="A.c"/><NavigationProperty Name="lines" Type="Collection(A.d)"/></EntityType>
      <EntityType Name="d" BaseType="A.c"><Property Name="qty" Type="Edm.Int32"/></EntityType>
      <EntityContainer Name="C"><EntitySet Name="cs" EntityType="N.c"/><FunctionImport Name="WhoAmI" Function="N.WhoAmI"/>
        <ActionImport Name="Send" Action="N.Send"/></EntityContainer>
    </Schema></DataServices></Edmx>`,
  );
  const found = (query: string) =>
    check(query, { metadata, from: query.startsWith('$') ? 'cs' : undefined }).map((one) => [
      one.code,
      show(query, one),
      one.message,
    ]);

  test('functions and actions of the service', () => {
    expect(found('WhoAmI()?$select=x')).toEqual([]);
    expect(found('/Send')).toEqual([]);
    expect(found('/Sendd')).toEqual([
      ['unknown-set', '/«Sendd»', 'The service has no set "Sendd". Did you mean "Send"?'],
    ]);
    expect(found('/xyz')).toEqual([['unknown-set', '/«xyz»', 'The service has no set "xyz".']]);
  });

  test.each([
    ['/cs/N.d?$select=qty', []],
    ["/cs('a%2Fone')/lines?$select=qty", []],
    ["/cs(name='one',x=1)/one?$select=name", []],
    ['/cs/lines/one?$select=name', []],
    ['/$batch', []],
    ['$filter=@a eq 1&@nme=1&@a=nme', []],
    ['https://h/x/css', []],
    [
      '$filter=$it/nme eq null',
      [
        [
          'unknown-field',
          '$filter=$it/«nme» eq null',
          '"c" has no field "nme". Did you mean "name"?',
        ],
      ],
    ],
    [
      '/cs/lines?$select=xx',
      [['unknown-field', '/cs/lines?$select=«xx»', '"d" has no field "xx".']],
    ],
    [
      '$filter=lines/any(l:l/qty eq 1) or lines eq 1 or tags/any() or qty eq 1',
      [
        [
          'unknown-field',
          '$filter=lines/any(l:l/qty eq 1) or lines eq 1 or tags/any() or «qty» eq 1',
          '"c" has no field "qty".',
        ],
      ],
    ],
    [
      '$filter=N.d/xx eq 1 and name eq null',
      [['unknown-field', '$filter=N.d/«xx» eq 1 and name eq null', '"d" has no field "xx".']],
    ],
    ['/cs/A.x?$select=nothing', []],
    ['/$crossjoin(cs)?$top=1', []],
    ['$filter=$it/name eq null and $root/cs(1)/nme eq null and @p eq name&@p=nme', []],
    ['$filter=lines/any(l:l/qty eq 1 and l/one/lines/any(m:m/qty eq l/qty))', []],
    ['$filter=lines/any(l:l/$count eq 1) and lines/$count eq 1 and one/$ref eq null', []],
    ["$filter=tags/any(t:t eq 'x')", []],
    ['$expand=lines($expand=lines($select=qty)),one($levels=2)', []],
    [
      '$select=nme',
      [['unknown-field', '$select=«nme»', '"c" has no field "nme". Did you mean "name"?']],
    ],
    [
      '$filter=lines/any(l:l/xx eq 1)',
      [['unknown-field', '$filter=lines/any(l:l/«xx» eq 1)', '"d" has no field "xx".']],
    ],
    [
      '$filter=lines/name eq null',
      [
        [
          'needs-any',
          '$filter=«lines»/name eq null',
          '"lines" holds many entries. Ask them with any or all: lines/any(x:x/...).',
        ],
      ],
    ],
    [
      '$filter=one/any(l:l/name eq null)',
      [
        [
          'not-a-collection',
          '$filter=«one»/any(l:l/name eq null)',
          '"one" holds one value. any and all need a collection.',
        ],
      ],
    ],
    [
      '$expand=tags',
      [
        [
          'not-a-relation',
          '$expand=«tags»',
          '"tags" is a field, not a relation. Put it into $select.',
        ],
      ],
    ],
    [
      '/cs/lins?$top=1',
      [['unknown-field', '/cs/«lins»?$top=1', '"c" has no field "lins". Did you mean "lines"?']],
    ],
  ])('%s', (query, expected) => {
    expect(found(query)).toEqual(expected);
  });

  test('an address of another service is not judged, and says so', () => {
    expect(found('https://h/x/css?$select=nme').map(([code]) => code)).toEqual([
      'names-not-checked',
    ]);
  });

  test('what a field is compared with', () => {
    const all = readMetadata(
      `<Edmx><DataServices><Schema Namespace="N"><EntityType Name="c">${[
        ['s', 'String'],
        ['b', 'Boolean'],
        ['d', 'Date'],
        ['t', 'DateTimeOffset'],
        ['g', 'Guid'],
        ['n', 'Decimal'],
        ['x', 'Duration'],
      ]
        .map(([name, type]) => `<Property Name="${name}" Type="Edm.${type}"/>`)
        .join(
          '',
        )}</EntityType><EntityContainer Name="C"><EntitySet Name="cs" EntityType="N.c"/></EntityContainer></Schema></DataServices></Edmx>`,
    );
    const words = (filter: string) =>
      check(`$filter=${filter}`, { metadata: all, from: 'cs' }).map(({ message }) => message);
    expect(words('s eq 1')).toEqual([
      '"s" is Edm.String. Compare it with a text in single quotes.',
    ]);
    expect(words("b eq 'x'")).toEqual(['"b" is Edm.Boolean. Compare it with true or false.']);
    expect(words('d eq 1')).toEqual([
      '"d" is Edm.Date. Compare it with a date such as 2026-01-31, without quotes.',
    ]);
    expect(words('t eq 1')).toEqual([
      '"t" is Edm.DateTimeOffset. Compare it with a date and time such as 2026-01-31T10:00:00Z, without quotes.',
    ]);
    expect(words("g ne 'x'")).toEqual(['"g" is Edm.Guid. Compare it with a GUID without quotes.']);
    expect(words("n in (1,'2')")).toEqual([
      '"n" is Edm.Decimal. Compare it with a number without quotes.',
    ]);
    expect(
      words("x eq 'P1D' and d eq 2026-01-01T00:00:00Z and s eq null and n add 'x' eq 1"),
    ).toEqual([]);
  });
});

describe('many names', () => {
  const metadata = readMetadata(
    `<Edmx><DataServices><Schema Namespace="N"><EntityType Name="c">${Array.from({ length: 20_000 }, (_, i) => `<Property Name="property${i}" Type="Edm.String"/>`).join('')}</EntityType><EntityContainer Name="C"><EntitySet Name="cs" EntityType="N.c"/></EntityContainer></Schema></DataServices></Edmx>`,
  );

  test('thousands of unknown names in a big description are answered at once', () => {
    const names = Array.from({ length: 4000 }, (_, i) => `propertx${i}`);
    const before = performance.now();
    const findings = check(`$select=${names.join(',')}`, { metadata, from: 'cs' });
    expect(performance.now() - before).toBeLessThan(90_000);
    expect(findings).toHaveLength(100);
    expect(findings[0]?.fix?.text).toBe('property0');
  });

  test('the first names of a long filter get their advice', () => {
    const filter = Array.from({ length: 300 }, (_, i) => `propertx${i} eq null`).join(' and ');
    const findings = check(`$filter=${filter}`, { metadata, from: 'cs' });
    expect(findings).toHaveLength(100);
    expect(findings.every(({ fix }) => fix !== undefined)).toBe(true);
  });
});
