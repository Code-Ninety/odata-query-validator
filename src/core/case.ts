import type { Finding } from './finding.ts';
import { FUNCTIONS } from './functions.ts';
import type { Expression, Name, Option } from './outline.ts';
import { URL_CONVENTIONS } from './sources.ts';
import { everyExpression } from './walk.ts';

/** The operator or built-in function that an expression is written with. */
function keyword(expression: Expression): Name | undefined {
  switch (expression.kind) {
    case 'binary':
    case 'unary':
      return expression.operator;
    case 'call':
      return FUNCTIONS.has(expression.name.text.toLowerCase()) ? expression.name : undefined;
    case 'path':
      return expression.lambda?.operator;
    default:
      return undefined;
  }
}

function warning({ text, start, end }: Name): Finding {
  const lower = text.toLowerCase();
  const message = `OData 4.0 services want "${lower}" in lower case.`;
  const fix = { start, end, text: lower };
  return {
    severity: 'warning',
    code: 'lower-case',
    start,
    end,
    message,
    fix,
    source: URL_CONVENTIONS,
  };
}

/** Operators and functions that are not written in lower case, in the option and inside it. */
export function caseWarnings(option: Option): Finding[] {
  const findings: Finding[] = [];
  const waiting = [option];
  for (let next = waiting.pop(); next !== undefined; next = waiting.pop()) {
    for (const expression of everyExpression(next.expressions)) {
      const name = keyword(expression);
      if (name !== undefined && name.text !== name.text.toLowerCase()) findings.push(warning(name));
    }
    for (const item of next.items) waiting.push(...item.options);
  }
  return findings;
}
