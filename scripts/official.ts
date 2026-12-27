// Fetches the official test cases of the OASIS OData committee and writes test/official/cases.json.
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { parse } from 'yaml';

const commit = '8646cfd15678d3f113bb015f44bcc7f51f85aa01';
const files = {
  'abnf/odata-abnf-testcases.yaml':
    'feded192570e4c7e64c60b47d9631ae20da7cd1c974d54ae58111cd84d12c921',
  'abnf/odata-aggregation-testcases.yaml':
    '31e2fa9df80f39904236a600236358d669f1850b151623a15f5061c39c2a1476',
  'abnf/odata-temporal-testcases.yaml':
    '7eedf712562a0b515343a442e581b138ed3df4e1bf78d650d1631fade5cf20ea',
};
interface Source {
  Constraints?: Record<string, string[]>;
  TestCases: { Name: string; Rule: string; Input: string; FailAt?: number }[];
}

const suites = [];
for (const [file, expected] of Object.entries(files)) {
  const url = `https://raw.githubusercontent.com/oasis-tcs/odata-abnf/${commit}/${file}`;
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
  const bytes = Buffer.from(await answer.arrayBuffer());
  const hash = createHash('sha256').update(bytes).digest('hex');
  if (hash !== expected) throw new Error(`${file} is not the file this project was tested with.`);
  const source = parse(bytes.toString('utf8')) as Source;
  const cases = source.TestCases.map(({ Name, Rule, Input, FailAt }) => ({
    name: Name,
    rule: Rule,
    input: Input,
    failAt: FailAt ?? null,
  }));
  suites.push({ file, names: source.Constraints ?? {}, cases });
  console.log(`${file}: ${cases.length} cases`);
}
const notice =
  'Converted from the test cases of the OASIS OData TC. Copyright OASIS Open. All Rights Reserved. Terms: LICENSE-OASIS.txt';
const repository = 'https://github.com/oasis-tcs/odata-abnf';
writeFileSync(
  'test/official/cases.json',
  `${JSON.stringify({ notice, repository, commit, suites }, null, 1)}\n`,
);
