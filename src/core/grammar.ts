import { compileGrammar, type Grammar } from './abnf.ts';
import { GRAMMAR_TEXTS } from './grammar-text.ts';

let compiled: Grammar | undefined;

/** The official grammar, compiled at first use. */
export function odataGrammar(): Grammar {
  compiled ??= compileGrammar(GRAMMAR_TEXTS);
  return compiled;
}
