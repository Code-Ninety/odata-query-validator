import type { Service } from '../../src/core/services.ts';

/** The query with the refused characters marked, the severity and the code. */
export type ServiceRow = readonly [marked: string, severity: 'error' | 'warning', code: string];

const LEARN = 'https://learn.microsoft.com/en-us';
const BC = `${LEARN}/dynamics365/business-central/dev-itpro/webservices`;
const DV = `${LEARN}/power-apps/developer/data-platform/webapi/query`;

/** Where each limit is documented. All read on 27 December 2026. */
export const sources: Readonly<Record<string, string>> = {
  'bc-or-fields': `${BC}/odata-known-limitations`,
  'bc-lambda': `${BC}/odata-known-limitations`,
  'bc-in': `${BC}/use-filter-expressions-in-odata-uris`,
  'bc-nested-function': `${BC}/use-filter-expressions-in-odata-uris`,
  'bc-not-listed': `${BC}/use-filter-expressions-in-odata-uris`,
  'dataverse-option': `${DV}/overview`,
  'dataverse-option-case': `${DV}/overview`,
  'dataverse-alias-in-expand': `${DV}/overview`,
  'dataverse-url-length': `${DV}/overview`,
  'dataverse-compute': `${DV}/select-columns`,
  'dataverse-expand-option': `${DV}/join-tables`,
  'dataverse-nested-expand': `${DV}/join-tables`,
  'dataverse-expand-count': `${DV}/join-tables`,
  'dataverse-lookup-any': `${DV}/filter-rows`,
  'dataverse-conditions': `${DV}/filter-rows`,
  'dataverse-wildcard': `${DV}/filter-rows`,
  'dataverse-function-name': `${DV}/filter-rows`,
  'dataverse-not-listed': `${DV}/filter-rows`,
  'dataverse-order-aggregate': `${DV}/aggregate-data`,
};

export const refused: Readonly<Record<Service, readonly ServiceRow[]>> = {
  'business-central': [
    ["$filter=City eq 'x' «or» Name eq 'y'", 'error', 'bc-or-fields'],
    ["$filter=(City eq 'x' and No eq '1') «or» City eq 'y'", 'error', 'bc-or-fields'],
    ["contains(City,'x') «or» contains(Name,'x')", 'error', 'bc-or-fields'],
    ["$filter=No eq '1' or (No eq '2' «or» Name eq 'x')", 'error', 'bc-or-fields'],
    ['customers?$expand=salesOrders($filter=a eq 1 «or» b eq 2)', 'error', 'bc-or-fields'],
    ['$filter=salesOrders/«any»(o:o/total gt 5)', 'error', 'bc-lambda'],
    ['$filter=Entry_No «in» (610, 612, 614)', 'warning', 'bc-in'],
    ["$filter=contains(«tolower»(City),'x')", 'warning', 'bc-nested-function'],
    ['$filter=«length»(City) gt 5', 'warning', 'bc-not-listed'],
    ['$filter=Amount «mul» 2 gt 5', 'warning', 'bc-not-listed'],
  ],
  dataverse: [
    ['accounts?$top=5&«$skip»=5', 'error', 'dataverse-option'],
    ['«$search»=blue', 'error', 'dataverse-option'],
    ['«$format»=json', 'error', 'dataverse-option'],
    ['«$Select»=name', 'error', 'dataverse-option-case'],
    ['«$compute»=a mul 2 as b', 'error', 'dataverse-compute'],
    ['accounts?$expand=Account_Tasks(«$skip»=1)', 'error', 'dataverse-expand-option'],
    ['accounts?$expand=Account_Tasks(«$count»=true)', 'error', 'dataverse-expand-option'],
    ['accounts?$expand=Account_Tasks(«$levels»=2)', 'error', 'dataverse-expand-option'],
    ['accounts?$expand=Account_Tasks(«$search»=blue)', 'error', 'dataverse-expand-option'],
    [
      'accounts?$expand=Account_Tasks($filter=subject eq «@p1»)&@p1=1',
      'error',
      'dataverse-alias-in-expand',
    ],
    ['accounts?$expand=a($expand=b(«$top»=1))', 'error', 'dataverse-nested-expand'],
    ['accounts?$expand=a($expand=b(«$orderby»=c))', 'error', 'dataverse-nested-expand'],
    [
      "$filter=primarycontactid/new_accounts/«any»(a:a/name eq 'x')",
      'error',
      'dataverse-lookup-any',
    ],
    ["$filter=startswith(name,«'%25value'»)", 'error', 'dataverse-wildcard'],
    ["$filter=endswith(name,«'value%25'»)", 'error', 'dataverse-wildcard'],
    [
      "$filter=«LastXDays»(PropertyName='createdon',PropertyValue=7)",
      'error',
      'dataverse-function-name',
    ],
    [
      "$filter=«Microsoft.Dynamics.CRM.LastXDay»(PropertyName='createdon',PropertyValue=7)",
      'error',
      'dataverse-function-name',
    ],
    ["$filter=«tolower»(name) eq 'x'", 'warning', 'dataverse-not-listed'],
    ['$filter=revenue «div» 2 gt 5', 'warning', 'dataverse-not-listed'],
    ["$filter=name «in» ('a','b')", 'warning', 'dataverse-not-listed'],
    [
      '$apply=groupby((statuscode),aggregate($count as n))&$orderby=«n» desc',
      'error',
      'dataverse-order-aggregate',
    ],
  ],
};

/** Queries of the kind the same pages print as examples. The service takes them, so nothing is found. */
export const taken: Readonly<Record<Service, readonly string[]>> = {
  'business-central': [
    "https://localhost:7048/BC240/ODataV4/Company('CRONUS International Ltd.')/Customer?$filter=City eq 'Miami'",
    '$filter=Entry_No gt 610 and Entry_No lt 615',
    '$schemaversion=2.1&$filter=EntryNo in (610, 612, 614)',
    '$schemaversion=2.2&$filter=EntryNo in (610, 612, 614)',
    '$filter=$it/No eq 1 or No eq 2',
    '$filter=No eq @a or No eq @b&@a=1&@b=2',
    "$filter=Country_Region_Code eq 'ES' and Payment_Terms_Code eq '14 DAYS'",
    "$filter=Country_Region_Code eq 'ES' or Country_Region_Code eq 'US'",
    "$filter=(City eq 'a' or City eq 'b') and (No eq '1' or No eq '2')",
    "$filter=VAT_Bus_Posting_Group ne 'EXPORT'",
    "$filter=endswith(VAT_Bus_Posting_Group,'RT')",
    "$filter=startswith(Name, 'S')",
    "$filter=substring(Location_Code, 5) eq 'RED'",
    "$filter=tolower(Location_Code) eq 'code red'",
    "$schemaversion=2.1&$filter=contains(tolower(field), 'some')",
    '$top=5&$skip=5&$orderby=No desc&$count=true',
  ],
  dataverse: [
    'accounts?$select=name,statecode,statuscode&$orderby=name&$top=1',
    'accounts?$select=name,revenue&$orderby=revenue asc,name desc&$filter=revenue ne null',
    'accounts?$select=name,revenue&$orderby=@p1 asc,@p2 desc&$filter=@p1 ne @p3&@p1=revenue&@p2=name',
    'contacts?$select=fullname&$filter=firstname eq lastname',
    "accounts?$filter=(contains(name,'sample') or contains(name,'test')) and revenue gt 5000",
    'accounts?$filter=Microsoft.Dynamics.CRM.Between(PropertyName=\'numberofemployees\',PropertyValues=["5","2000"])',
    'contacts?$filter=Microsoft.Dynamics.CRM.In(PropertyName=@p1,PropertyValues=@p2)&@p1=\'lastname\'&@p2=["OBrian","O\'Bryan"]',
    "contacts?$select=fullname&$filter=lastname eq 'O''Bryan'",
    "accounts?$filter=primarycontactid/createdby/fullname eq 'System Administrator'&$expand=primarycontactid($select=fullname,_createdby_value;$expand=createdby($select=fullname))&$top=1",
    "accounts?$select=name&$filter=Account_Emails/any(e:contains(e/subject,'sometext') and e/statecode eq 0)",
    "accounts?$filter=(contact_customer_accounts/any(c:c/jobtitle eq 'jobtitle' and c/opportunity_customer_contacts/any(o:o/description ne 'N/A'))) and endswith(name,'Inc.')",
    'accounts?$apply=groupby((statuscode),aggregate($count as count))',
    'accounts?$expand=Account_Tasks($select=subject;$filter=statecode eq 1;$orderby=createdon;$top=3)',
    "accounts?$filter=contains(name,'50%25 off')",
  ],
};
