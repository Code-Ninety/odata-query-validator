import { Csdl, type Declared } from './csdl.ts';
import { readXml } from './xml.ts';

/** The names in a service's $metadata document (CSDL XML). */
export interface Metadata {
  /** Entity sets and singletons, with the full name of their type. */
  readonly sets: ReadonlyMap<string, string>;
  /** Functions and actions that are called without a set, such as `WhoAmI`. */
  readonly imports: ReadonlySet<string>;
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

/** Every type holds the members of its base types too: this many in all, and no more. */
const MOST_MEMBERS = 2_000_000;

/** A schema's alias is replaced by its namespace. */
function fullName(name: string, aliases: ReadonlyMap<string, string>): string {
  const dot = name.lastIndexOf('.');
  const namespace = aliases.get(name.slice(0, Math.max(0, dot)));
  return namespace === undefined ? name : `${namespace}${name.slice(dot)}`;
}

/** A type and its base types that are not built yet, the type first. Circles are cut. */
function chainOf(name: string, csdl: Csdl, built: ReadonlyMap<string, StructuredType>): string[] {
  const chain: string[] = [];
  const seen = new Set<string>();
  let next: string | undefined = name;
  while (next !== undefined && csdl.types.has(next) && !(built.has(next) || seen.has(next))) {
    chain.push(next);
    seen.add(next);
    const base: string | undefined = csdl.types.get(next)?.base;
    next = base === undefined ? undefined : fullName(base, csdl.aliases);
  }
  return chain;
}

/** Builds a type whose base type is built, and tells how many members it has. */
function build(name: string, csdl: Csdl, built: Map<string, StructuredType>): number {
  const declared = csdl.types.get(name) as Declared;
  const base = built.get(fullName(declared.base ?? '', csdl.aliases));
  const members = new Map(base?.members);
  for (const [member, written] of declared.members) {
    members.set(member, { ...written, type: fullName(written.type, csdl.aliases) });
  }
  built.set(name, { name, members, open: declared.open || base?.open === true });
  return members.size;
}

/**
 * Reads a $metadata document. Throws a SyntaxError with line and column for XML that is broken,
 * and for any document type declaration: entities of a document are never expanded.
 */
export function readMetadata(xml: string): Metadata {
  if (xml.length > MAX_METADATA) {
    throw new RangeError(`The $metadata document is longer than ${MAX_METADATA} characters.`);
  }
  const csdl = new Csdl();
  readXml(xml, csdl);
  if (csdl.old) {
    throw new SyntaxError('This describes a service of OData 2 or 3. Only OData 4 is read.');
  }
  const types = new Map<string, StructuredType>();
  let members = 0;
  for (const name of csdl.types.keys()) {
    for (const next of chainOf(name, csdl, types).reverse()) {
      members += build(next, csdl, types);
      if (members > MOST_MEMBERS) {
        throw new RangeError('The types of the $metadata document inherit too many members.');
      }
    }
  }
  const sets = [...csdl.sets].map(([set, type]) => [set, fullName(type, csdl.aliases)] as const);
  return { sets: new Map(sets), imports: csdl.imports, types };
}
