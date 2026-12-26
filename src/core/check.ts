import type { Finding } from './finding.ts';
import { odataGrammar } from './grammar.ts';
import { type Match, match, type Names } from './match.ts';
import type { Metadata } from './metadata.ts';
import type { Kind } from './pieces.ts';
import type { Service } from './services.ts';

/** The longest query that is read, in UTF-16 units. Dataverse stops at 65,536 characters. */
export const MAX_LENGTH = 65_536;

export interface Options {
  /** What the text is. Left out, it is told from the text itself: see SPEC.md. */
  readonly as?: Kind | undefined;
  /** Adds the limits this service documents. */
  readonly service?: Service | undefined;
  /** Checks the names in the query against this description. */
  readonly metadata?: Metadata | undefined;
  /** The entity set the options belong to, when the query has no path. */
  readonly from?: string | undefined;
  /** Reads the text by the letter of the grammar: no leniency for blanks and unencoded characters. */
  readonly strict?: boolean | undefined;
}

/** Checks a query: a URL, its options, or a filter on its own. Findings stand in the order of the text. */
export function check(_query: string, _options: Options = {}): Finding[] {
  throw new Error('Not written yet.');
}

/** Matches a text against one rule of the official OData grammar, by the letter. */
export function matchRule(rule: string, text: string, names?: Names): Match {
  return match(odataGrammar(), rule, text, names === undefined ? {} : { names });
}
