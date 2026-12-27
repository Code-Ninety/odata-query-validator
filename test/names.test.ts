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

describe('imports and many names', () => {
  const metadata = readMetadata(
    `<Edmx><DataServices><Schema Namespace="N"><EntityType Name="c">${Array.from({ length: 20_000 }, (_, i) => `<Property Name="property${i}" Type="Edm.String"/>`).join('')}</EntityType><EntityContainer Name="C"><EntitySet Name="cs" EntityType="N.c"/><FunctionImport Name="WhoAmI" Function="N.WhoAmI"/><ActionImport Name="Send" Action="N.Send"/></EntityContainer></Schema></DataServices></Edmx>`,
  );

  test('functions and actions of the service are not unknown sets', () => {
    expect(check('WhoAmI()?$select=x', { metadata })).toEqual([]);
    expect(check('/Send', { metadata })).toEqual([]);
    expect(check('/Sendd', { metadata })).toMatchObject([{ code: 'unknown-set' }]);
  });

  test('thousands of unknown names in a big description are answered at once', () => {
    const names = Array.from({ length: 4000 }, (_, i) => `propertx${i}`);
    const before = performance.now();
    const findings = check(`$select=${names.join(',')}`, { metadata, from: 'cs' });
    expect(performance.now() - before).toBeLessThan(5000);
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
