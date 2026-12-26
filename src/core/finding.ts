/** One thing that is wrong, or that some services will not take. */
export interface Finding {
  /** `error`: the query is wrong, or the chosen service does not take it. `warning`: it may not work everywhere. */
  readonly severity: 'error' | 'warning';
  /** A stable name for the kind of mistake, listed in SPEC.md. */
  readonly code: string;
  /** The wrong characters, as a slice of the query: UTF-16 units from 0. Empty when something is missing there. */
  readonly start: number;
  readonly end: number;
  /** One or two sentences: what is wrong and what to write. */
  readonly message: string;
  /** A change that makes the checker read further. Left out when only the writer can know. */
  readonly fix?: Fix;
  /** The page that states the rule, for rules that are not in the grammar. */
  readonly source?: string;
}

/** Puts `text` in the place of the characters from `start` to `end`. */
export interface Fix {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}
