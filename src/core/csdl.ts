import type { Member } from './metadata.ts';
import type { Handler } from './xml.ts';

/** A type as it is written down, before aliases and base types are looked up. */
export interface Declared {
  readonly members: Map<string, Member>;
  readonly base: string | undefined;
  readonly open: boolean;
}

const OLD = /^[1-3]\./;
const IMPORT = /^(?:Action|Function)Import$/;
const COLLECTION = /^Collection\((.*)\)$/;

/** Collects what the elements of a CSDL document declare. */
export class Csdl implements Handler {
  readonly types = new Map<string, Declared>();
  readonly sets = new Map<string, string>();
  /** Functions and actions that are called like a set. */
  readonly imports = new Set<string>();
  /** An OData 2 or 3 service has another kind of description. */
  old = false;
  readonly aliases = new Map<string, string>();
  private readonly path: string[] = [];
  private namespace = '';
  private current: Declared | undefined;

  open(tag: string, attributes: ReadonlyMap<string, string>): void {
    const element = tag.slice(tag.indexOf(':') + 1);
    const parent = this.path.at(-1);
    this.path.push(element);
    if (element === 'Edmx') this.old = OLD.test(attributes.get('Version') ?? '');
    else if (element === 'Schema') this.schema(attributes);
    else if (parent === 'Schema') this.type(element, attributes);
    else if (parent === 'EntityContainer') this.set(element, attributes);
    else if (parent === 'EntityType' || parent === 'ComplexType') this.member(element, attributes);
  }

  close(): void {
    const element = this.path.pop();
    if (element === 'EntityType' || element === 'ComplexType') this.current = undefined;
  }

  private schema(attributes: ReadonlyMap<string, string>): void {
    this.namespace = attributes.get('Namespace') ?? '';
    const alias = attributes.get('Alias');
    if (alias !== undefined) this.aliases.set(alias, this.namespace);
  }

  private type(element: string, attributes: ReadonlyMap<string, string>): void {
    const name = attributes.get('Name');
    if (name === undefined || (element !== 'EntityType' && element !== 'ComplexType')) return;
    const open = attributes.get('OpenType') === 'true';
    this.current = { members: new Map(), base: attributes.get('BaseType'), open };
    this.types.set(`${this.namespace}.${name}`, this.current);
  }

  private member(element: string, attributes: ReadonlyMap<string, string>): void {
    const name = attributes.get('Name');
    if (name === undefined || !(element === 'Property' || element === 'NavigationProperty')) return;
    const written = attributes.get('Type') ?? '';
    const inner = COLLECTION.exec(written)?.[1];
    this.current?.members.set(name, {
      kind: element === 'Property' ? 'property' : 'navigation',
      type: inner ?? written,
      collection: inner !== undefined,
    });
  }

  private set(element: string, attributes: ReadonlyMap<string, string>): void {
    const name = attributes.get('Name');
    if (name !== undefined && IMPORT.test(element)) this.imports.add(name);
    const type = attributes.get(element === 'Singleton' ? 'Type' : 'EntityType');
    if (name === undefined || type === undefined) return;
    if (element === 'EntitySet' || element === 'Singleton') this.sets.set(name, type);
  }
}
