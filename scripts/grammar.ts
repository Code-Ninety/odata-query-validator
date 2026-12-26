// Writes src/core/grammar-text.ts from the official files: the same rules, without the comments.
import { readFileSync, writeFileSync } from 'node:fs';

const files = ['odata-abnf-construction-rules', 'odata-aggregation-abnf', 'odata-temporal-abnf'];
const texts = files.map((name) =>
  readFileSync(`grammar/${name}.txt`, 'utf8')
    .split(/\r?\n/)
    // A ";" inside a quoted literal is no comment.
    .map((line) => line.replace(/^((?:[^";]|"[^"]*")*);.*$/, '$1').trimEnd())
    .filter((line) => line !== '')
    .join('\n'),
);
writeFileSync(
  'src/core/grammar-text.ts',
  `// Made by scripts/grammar.ts from the files in grammar/. Do not edit.
// Copyright © OASIS Open. All Rights Reserved. Terms: LICENSE-OASIS.txt

/** The OData 4.01 grammar and its extensions for aggregation and temporal data. */
export const GRAMMAR_TEXTS: readonly string[] = [
${texts.map((text) => `  ${text.includes('\\') ? 'String.raw' : ''}\`${text}\`,\n`).join('')}];
`,
);
