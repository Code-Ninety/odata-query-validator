import { describe, expect, test } from 'vitest';
import { HELP, run } from '../src/command.ts';
import { readText } from '../src/read.ts';

const files: Record<string, string> = {
  'queries.txt': '$top=5\n\n# a remark\n$filter=a > 1\n',
  'metadata.xml':
    '<Edmx><DataServices><Schema Namespace="N"><EntityType Name="c"><Property Name="name" Type="Edm.String"/></EntityType><EntityContainer Name="C"><EntitySet Name="cs" EntityType="N.c"/></EntityContainer></Schema></DataServices></Edmx>',
  '-': "$filter=Name eq 'x\n",
};

async function command(...args: string[]) {
  let [out, err, served] = ['', '', false];
  const code = await run(args, {
    version: '1.2.3',
    read: async (path) => {
      const text = files[path];
      if (text === undefined) throw new Error(`No such file: ${path}`);
      return text;
    },
    page: () => '<!doctype html>the page\n',
    out: (text) => {
      out += text;
    },
    err: (text) => {
      err += text;
    },
    serve: async () => {
      served = true;
    },
  });
  return { code, out, err, served };
}

describe('command', () => {
  test('a right query', async () => {
    expect(await command("Name eq 'x'")).toEqual({
      code: 0,
      out: 'No mistakes found.\n',
      err: '',
      served: false,
    });
  });

  test('a wrong query: the place, the mistake and the fix', async () => {
    const { code, out } = await command('$filter=balance > 1000');
    expect(code).toBe(1);
    const [query, caret, error, fixed, end] = out.split('\n');
    expect(query).toBe('$filter=balance > 1000');
    expect(caret).toBe('                ^');
    expect(error).toMatch(/^error: .*"gt"/);
    expect(fixed).toBe('  try: $filter=balance gt 1000');
    expect(end).toBe('');
  });

  test('the whole wrong part is underlined', async () => {
    expect((await command('$filer=a eq 1')).out.split('\n')[1]).toBe('^^^^^^');
  });

  test('a warning alone is no failure', async () => {
    const { code, out } = await command('filter=a eq 1');
    expect(code).toBe(0);
    expect(out).toMatch(/^warning: /m);
  });

  test('a rule from outside the grammar shows its source', async () => {
    const { out } = await command('--service', 'dataverse', '$skip=5');
    expect(out).toMatch(/^ {2}source: https:\/\/learn\.microsoft\.com\//m);
  });

  test('a file holds one query in each line; empty lines and remarks are passed over', async () => {
    const { code, out } = await command('--file', 'queries.txt');
    expect(code).toBe(1);
    expect(out).toContain('$filter=a > 1\n          ^');
    expect(out).not.toContain('remark');
  });

  test('standard input is one query', async () => {
    const { code, out } = await command('-');
    expect([code, out.includes('error')]).toEqual([1, true]);
  });

  test('names are checked against $metadata', async () => {
    const { code, out } = await command('--metadata', 'metadata.xml', '--from', 'cs', "nme eq 'x'");
    expect(code).toBe(1);
    expect(out).toContain("  try: name eq 'x'");
  });

  test('JSON', async () => {
    const { code, out } = await command('--json', '$top=1', '$filter=a > 1');
    expect(code).toBe(1);
    expect(JSON.parse(out)).toMatchObject([
      { query: '$top=1', findings: [] },
      { query: '$filter=a > 1', findings: [{ code: 'symbol-operator', start: 10, end: 11 }] },
    ]);
  });

  test('strict and as', async () => {
    expect((await command('$filter= a eq 1')).code).toBe(0);
    expect((await command('--strict', '$filter= a eq 1')).code).toBe(1);
    expect((await command('--as', 'options', 'a=1')).code).toBe(0);
  });

  test('a query cannot steer the terminal', async () => {
    const { out } = await command('$filter=\u001b[2J\u202e\u0007 > 1');
    // biome-ignore lint/suspicious/noControlCharactersInRegex: these are the characters in question
    expect(out).not.toMatch(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/);
  });

  test('a long query is cut around the mistake', async () => {
    const { out } = await command(`$filter=${'a eq 1 and '.repeat(100)}b > 1`);
    const [query = '', caret = ''] = out.split('\n');
    expect(query.length).toBeLessThanOrEqual(120);
    expect(query[caret.indexOf('^')]).toBe('>');
  });

  test('--page writes the browser page, and nothing beside it', async () => {
    const page = { code: 0, out: '<!doctype html>the page\n', err: '', served: false };
    expect(await command('--page')).toEqual(page);
    for (const args of [
      ['--page', 'a eq 1'],
      ['--json', '--page'],
    ]) {
      const { code, out, err } = await command(...args);
      expect([code, out, err]).toEqual([2, '', '--page stands alone.\n']);
    }
  });

  test('starts the MCP server', async () => {
    expect(await command('mcp')).toMatchObject({ code: 0, served: true });
  });

  test('help and version', async () => {
    expect(await command('--help')).toMatchObject({ code: 0, out: HELP });
    expect(await command('-v')).toMatchObject({ code: 0, out: '1.2.3\n' });
  });

  test.each([
    [[], 'Usage'],
    [['--nothing'], '--nothing'],
    [['--service', 'sap', '$top=1'], 'business-central, dataverse'],
    [['--as', 'x', '$top=1'], 'url, options, filter'],
    [['--file', 'gone.txt'], 'No such file: gone.txt'],
    [['--metadata', 'queries.txt', '$top=1'], 'line 1'],
    [['--metadata', 'metadata.xml', '--from', 'xs', '$top=1'], 'xs'],
    [['--from', 'cs', '$top=1'], '--metadata'],
    [['x'.repeat(65_537)], '65,536'],
  ])('answers 2 when it cannot run: %j', async (args, words) => {
    const { code, err } = await command(...args);
    expect(code).toBe(2);
    expect(err).toContain(words);
  });
});

describe('readText', () => {
  async function* chunks(...parts: number[][]) {
    for (const part of parts) yield Uint8Array.from(part);
  }

  test('joins a character that is split between two chunks', async () => {
    expect(await readText(chunks([0xc3], [0xa9]), 10)).toBe('é');
  });

  test('stops at the size limit', async () => {
    await expect(readText(chunks([65, 66], [67]), 2)).rejects.toThrow(RangeError);
  });

  test('refuses bytes that are not UTF-8', async () => {
    await expect(readText(chunks([0xff]), 10)).rejects.toThrow(TypeError);
  });
});
