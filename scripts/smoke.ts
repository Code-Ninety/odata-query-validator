// Installs the packed package in an empty folder and uses it the ways a stranger would.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { npm } from './npm.ts';

const { name, version } = JSON.parse(readFileSync('package.json', 'utf8')) as {
  name: string;
  version: string;
};
const tsc = resolve('node_modules/typescript/bin/tsc');
const folder = mkdtempSync(join(tmpdir(), 'smoke-'));
try {
  const [packed] = JSON.parse(
    npm(['pack', '--json', '--ignore-scripts', '--loglevel=error', '--pack-destination', folder]),
  ) as { filename: string }[];
  assert(packed);
  writeFileSync(join(folder, 'package.json'), '{ "private": true, "type": "module" }');
  npm(['install', '--ignore-scripts', '--no-audit', '--no-fund', `./${packed.filename}`], folder);

  // Library, and its types as a strict user sees them.
  writeFileSync(
    join(folder, 'use.ts'),
    `import { check } from '${name}';
const fix: string | undefined = check('$filter=a > 1')[0]?.fix?.text;
if (fix !== 'gt') throw new Error('wrong answer');
`,
  );
  const strict = ['--strict', '--module', 'nodenext', '--target', 'es2023', '--types', ''];
  execFileSync(process.execPath, [tsc, ...strict, 'use.ts'], { cwd: folder, stdio: 'inherit' });
  execFileSync(process.execPath, ['use.js'], { cwd: folder, stdio: 'inherit' });

  // The notice of the grammar travels with it.
  assert.match(
    readFileSync(join(folder, 'node_modules', name, 'LICENSE-OASIS.txt'), 'utf8'),
    /Copyright © OASIS Open/,
  );

  // Command: exit codes, output, standard input.
  const [right, wrong] = [command(['-'], "Name eq 'x'\n"), command(['$filter=a > 1'])];
  assert.deepEqual([right.status, right.stdout], [0, 'No mistakes found.\n']);
  assert.equal(wrong.status, 1);
  assert.match(wrong.stdout, /^ {2}try: \$filter=a gt 1$/m);
  assert.equal(command(['--version']).stdout, `${version}\n`);
  assert.equal(command(['--file', 'no-such-file']).status, 2);
  assert.equal(command(['--page']).stdout, readFileSync('dist-page/index.html', 'utf8'));

  // MCP server: one request in, one answer out, and it ends when its input closes.
  const _meta = {
    'io.modelcontextprotocol/protocolVersion': '2026-07-28',
    'io.modelcontextprotocol/clientCapabilities': {},
  };
  const request = { jsonrpc: '2.0', id: 1, method: 'server/discover', params: { _meta } };
  const mcp = command(['mcp'], `${JSON.stringify(request)}\n`);
  assert.equal(mcp.status, 0);
  assert.deepEqual(JSON.parse(mcp.stdout).result.supportedVersions, ['2026-07-28']);

  console.log(`${packed.filename}: library, types, command, page and MCP server work`);
} finally {
  rmSync(folder, { recursive: true, force: true });
}

function command(args: string[], input = '') {
  const cli = process.env['npm_execpath'] ?? '';
  const all = [cli, 'exec', '--offline', '--no', '--', name, ...args];
  return spawnSync(process.execPath, all, {
    cwd: folder,
    input,
    encoding: 'utf8',
    timeout: 30_000,
  });
}
