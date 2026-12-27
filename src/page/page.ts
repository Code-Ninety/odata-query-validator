import { check, MAX_LENGTH } from '../core/check.ts';
import type { Finding } from '../core/finding.ts';
import { type Metadata, readMetadata } from '../core/metadata.ts';
import { SERVICES } from '../core/services.ts';
import { applied } from '../show.ts';

const METADATA_BYTES = 200_000_000;
/** How much of a long query is shown before and behind the wrong part. */
const AROUND = 80;

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`The page has no element "${id}".`);
  return found as T;
}

const query = element<HTMLTextAreaElement>('query');
const service = element<HTMLSelectElement>('service');
const file = element<HTMLInputElement>('metadata');
const from = element<HTMLInputElement>('from');
const problem = element('problem');
const summary = element('summary');
const list = element('findings');
let metadata: Metadata | undefined;

/** Text of somebody else goes in as text, never as markup. */
function make(tag: string, text = ''): HTMLElement {
  const made = document.createElement(tag);
  made.textContent = text;
  return made;
}

function place(text: string, { start, end }: Finding): HTMLElement {
  const line = make('pre');
  line.append(
    text.slice(Math.max(0, start - AROUND), start),
    make('mark', text.slice(start, end)),
    text.slice(end, end + AROUND),
  );
  return line;
}

function item(text: string, finding: Finding): HTMLElement {
  const made = make('li');
  made.className = finding.severity;
  made.append(place(text, finding), make('p', `${finding.severity}: ${finding.message}`));
  const { fix, source } = finding;
  if (fix !== undefined) {
    const button = make('button', 'Fix it');
    button.setAttribute('type', 'button');
    button.addEventListener('click', () => {
      query.value = applied(text, fix);
      show();
    });
    made.append(button);
  }
  // Sources come from the checker itself, not from the query.
  if (source !== undefined) {
    const link = make('a', 'Source');
    link.setAttribute('href', source);
    link.setAttribute('rel', 'noreferrer');
    made.append(' ', link);
  }
  return made;
}

function counted(findings: readonly Finding[]): string {
  const parts = (['error', 'warning'] as const).flatMap((severity) => {
    const count = findings.filter((one) => one.severity === severity).length;
    const word = severity === 'error' ? 'mistake' : 'warning';
    return count === 0 ? [] : [`${count} ${word}${count === 1 ? '' : 's'}`];
  });
  return parts.length === 0 ? 'No mistakes found.' : parts.join(', ');
}

function chosenSet(): string | undefined {
  const name = from.value.trim();
  if (name === '' || metadata === undefined) return undefined;
  if (metadata.sets.has(name)) return name;
  problem.textContent = `The metadata has no entity set "${name}".`;
  return undefined;
}

function show(): void {
  const text = query.value;
  list.replaceChildren();
  problem.textContent = '';
  summary.textContent = '';
  if (text === '') return;
  if (text.length > MAX_LENGTH) {
    problem.textContent = 'The query is longer than 65,536 characters.';
    return;
  }
  const findings = check(text, {
    service: SERVICES.find((one) => one === service.value),
    metadata,
    from: chosenSet(),
  });
  summary.textContent = counted(findings);
  list.append(...findings.map((finding) => item(text, finding)));
}

async function load(): Promise<void> {
  const [chosen] = file.files ?? [];
  metadata = undefined;
  let failed = '';
  if (chosen !== undefined) {
    try {
      if (chosen.size > METADATA_BYTES) throw new RangeError('The file is too large.');
      metadata = readMetadata(await chosen.text());
    } catch (error) {
      failed = error instanceof Error ? error.message : String(error);
    }
  }
  show();
  if (failed !== '') problem.textContent = `The $metadata file was not read: ${failed}`;
}

query.addEventListener('input', show);
service.addEventListener('change', show);
from.addEventListener('input', show);
file.addEventListener('change', load);
