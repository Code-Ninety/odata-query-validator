import { describe, expect, test } from 'vitest';
import { check } from '../src/core/check.ts';
import { mark, show } from './mark.ts';

/** The first error: the query with its place marked, and all that is said about it. */
const says = (query: string, options = {}) => {
  const [first] = check(query, options).filter(({ severity }) => severity === 'error');
  return first && [show(query, first), first.message];
};
type Row = readonly [marked: string, message: string];
const rows = (table: readonly Row[]) =>
  test.each(table)('%s: %s', (marked, message) => {
    expect(says(mark(marked).query)).toEqual([marked, message]);
  });

// Right uses stand before the mistake and other mistakes behind it: only the first is named.
describe('functions', () => {
  rows([
    [
      "$filter=contains(a,'b') and «contans»(c,'d') and containz(e,'f')",
      'OData has no function "contans". Did you mean "contains"?',
    ],
    [
      '$filter=«isnull»(a) eq 1',
      'OData has no function "isnull". Look for it in the list of the service.',
    ],
    ["«contans»(a,'b')", 'OData has no function "contans". Did you mean "contains"?'],
    [
      "$expand=a($select=b;$filter=«contans»(c,'d');$orderby=containz(e,'f'))",
      'OData has no function "contans". Did you mean "contains"?',
    ],
    [
      "$filter=substring(a,1) eq 'b' and substring(a,1,2«,»3) eq 'c' and trim(a,b) eq 'd'",
      'substring takes 2 to 3 values.',
    ],
    [
      "$filter=concat(concat(a,b),(c)) eq 'x' and concat(concat(a,b)«)» eq 'c'",
      'concat takes 2 values.',
    ],
    ["$filter=tolower(a«,»b) eq 'c'", 'tolower takes 1 value.'],
    ['$filter=now(1«)» gt a', 'now takes 0 values.'],
    ['$filter=round( «)» eq 1', 'round takes 1 value.'],
    [
      '$filter=a/any(b:b eq 1) and Items/any(«»c gt 1)',
      '"any" needs a name for one entry and a colon, such as any(x:x/Quantity gt 5).',
    ],
    [
      '$filter=Items/all(i«->»i/a eq 1)',
      '"all" needs a name for one entry and a colon, such as all(x:x/Quantity gt 5).',
    ],
    [
      '$filter=a «!» b and Items/any(c gt 1) and contans(d) and tolower(e,f)',
      '"!" is not an OData operator. Write "not".',
    ],
  ]);

  test('a key is not a function', () => {
    expect(says('/contans(a§)')?.[1]).toContain('cannot stand here');
    expect(says('$expand=contans(a§)')?.[1]).toContain('cannot stand here');
  });
});

describe('operators', () => {
  rows([
    ['$filter=a eq 1 and b «>=» 2 and c == 3', '">=" is not an OData operator. Write "ge".'],
    ["$filter=Name«=»'x'", '"=" is not an OData operator. Write "eq".'],
    [
      "$filter=a eq 1 and Address/City «like» 'x' and c equals 2",
      `"like" is not an OData operator. Write contains(Address/City,'x').`,
    ],
    [
      "$filter=trim(a) «contains» 'x'",
      `"contains" is not an OData operator. Write contains(Name,'x').`,
    ],
    ['$filter=a «like» ', `"like" is not an OData operator. Write contains(a,'x').`],
    ['$filter=a «equals» 2 and b like 3', '"equals" is not an OData operator. Write "eq".'],
    ['$filter=a «not in» (1)', '"not in" is not an OData operator. Write not (Field in (...)).'],
    [
      '$filter=a eq 1 and b «eqq» 2 andd c eq 3',
      '"eqq" is not an OData operator. Did you mean "eq"?',
    ],
    ['$filter=a eq 1 «ANDD» b eq 3', '"ANDD" is not an OData operator. Did you mean "and"?'],
    [
      '$filter=a gt eqq«§»',
      '"§" cannot stand here. Expected: a blank, "/", "(", "/aggregate" or the end.',
    ],
    ['$filter=a «xyz» 1', '"xyz" cannot stand here. Expected: an operator such as eq or and.'],
    [
      "$filter=N.f(a=1) and «Address.City» eq 'x'",
      'The parts of a path are joined by "/". Write "Address/City".',
    ],
  ]);
});

describe('brackets', () => {
  rows([
    ['$filter=(a eq «§» 1', '"§" cannot stand here. Expected: a value or a name.'],
    [
      "$filter=(a eq 1 «§» (b eq 'c'",
      '"§" cannot stand here. Expected: an operator such as eq or and or ")".',
    ],
    ['$filter=(a eq 1«»', '")" is missing: the "(" at character 9 is still open.'],
    ['$filter=(a) and (b eq [1]«»', '")" is missing: the "(" at character 17 is still open.'],
    ['@p=[1,[2]«»', '"]" is missing: the "[" at character 4 is still open.'],
    ['$filter=(a eq 1)«)» and (b', 'This ")" closes nothing. Take it out.'],
    ['$filter=a in (1,2«]»', '"]" does not close the "(" at character 14. Write ")".'],
    ['@p=[1,2«)»', '")" does not close the "[" at character 4. Write "]".'],
    ['$filter=a in «1, 2» and b eq 1', 'The values behind "in" stand in brackets, such as (1,2).'],
    [
      '$filter=a in (1,2«,») and b in 3,4',
      'There is nothing between two commas, or behind the last one. Take the comma out.',
    ],
    ["$filter=a eq 'x'«»and b eq 1and c eq 2", 'A blank is missing here.'],
    ['$filter=a eq 1 or«»(b eq 2)', 'A blank is missing here.'],
    ['$filter=a and not«»(b eq 2)', 'A blank is missing here.'],
    ['$filter=a eq§ 1'.replace('§', '«§»'), '"§" cannot stand here. Expected: a blank.'],
  ]);
});

describe('texts', () => {
  rows([
    ['$filter=a eq «"b"» and c eq "d"', "Texts in OData stand in single quotes, such as 'x'."],
    ["$filter=a eq 'O«'»B' and c eq 1", "An apostrophe inside a text is written twice: ''."],
    [
      "$filter=a eq 'b' and c eq «'d»",
      "This text has no closing quote. An apostrophe inside a text is written twice: ''.",
    ],
    ["$filter=a eq 'b' and c eq 'd «&» e'", 'A "&" in a text has to be written as %26.'],
    ["$filter=a eq '%20b' and c eq '50«%»'", 'A "%" in a text has to be written as %25.'],
    ["$filter=a eq «''b''»", "A text stands between single quotes, one on each side: 'x'."],
    [
      "$filter=a eq '' and b«+»eq+1",
      '"+" is not a blank in OData. Write a blank, or %20 in an address.',
    ],
  ]);
});

describe('older versions and dates', () => {
  rows([
    [
      "$filter=«substringof('a', b/c)» and d eq 5L",
      `"substringof" is OData 2 and 3. Write contains(b/c,'a').`,
    ],
    [
      `$filter=«substringof('${'a'.repeat(50)}',b)»`,
      '"substringof" is OData 2 and 3. Write contains(field,text).',
    ],
    [
      "$filter=a eq 1 and b lt «datetime'2026-01-01T10:00'»",
      "datetime'...' is OData 2 and 3. Write the value without it and without quotes.",
    ],
    [
      '$filter=a eq 1 and b eq «-5.5M» and c eq 5L',
      'A letter behind a number is OData 2 and 3. Write the number alone.',
    ],
    ['«$inlinecount=none»', '"$inlinecount" is OData 2 and 3. Write $count=false.'],
    ['«$inlinecount=allpages»&$top=1', '"$inlinecount" is OData 2 and 3. Write $count=true.'],
    [
      '$filter=a gt 2026-01-01T10:00:00Z and b lt 2026-02-01T10:00:00.5«»',
      'A date and time ends with "Z" for UTC, or with an offset such as %2B02:00 or -05:00.',
    ],
    ['$filter=b lt «2026-02-01 10:00-05:00»', 'A date and time is written 2026-01-31T10:00:00Z.'],
    ['$filter=b lt «1.2.2026»', 'A date is written year, month, day: 2026-01-31.'],
    ['$filter=b lt «2026/1/2»', 'A date is written year, month, day: 2026-01-31.'],
  ]);
});
