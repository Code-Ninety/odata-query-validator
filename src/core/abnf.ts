/** A grammar in the notation of RFC 5234 and RFC 7405, ready to be matched. */
export interface Grammar {
  /** The names of all rules, in lower case: rule names ignore case. */
  readonly rules: ReadonlySet<string>;
}

/**
 * Reads the texts as one grammar; `=/` in a later text adds to a rule of an earlier one.
 * Throws a SyntaxError that names the rule for text that is no ABNF, and for a rule that is used
 * but not defined.
 */
export function compileGrammar(_texts: readonly string[]): Grammar {
  throw new Error('Not written yet.');
}
