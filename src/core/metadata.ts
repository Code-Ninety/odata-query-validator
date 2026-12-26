/** The names in a service's $metadata document (CSDL XML). */
export interface Metadata {
  /** Entity sets and singletons, with the full name of their type. */
  readonly sets: ReadonlyMap<string, string>;
  /** By full name; a schema's alias is replaced by its namespace. */
  readonly types: ReadonlyMap<string, StructuredType>;
}

export interface StructuredType {
  readonly name: string;
  /** Own and inherited members. */
  readonly members: ReadonlyMap<string, Member>;
  /** An open type can have members that its description does not name. */
  readonly open: boolean;
}

export interface Member {
  readonly kind: 'property' | 'navigation';
  /** `Edm.String`, or the full name of a type of the service. */
  readonly type: string;
  readonly collection: boolean;
}

/** The longest document that is read, in UTF-16 units. */
export const MAX_METADATA = 50_000_000;

/**
 * Reads a $metadata document. Throws a SyntaxError with line and column for XML that is broken,
 * and for any document type declaration: entities of a document are never expanded.
 */
export function readMetadata(_xml: string): Metadata {
  throw new Error('Not written yet.');
}
