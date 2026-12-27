// Opens the built page in the installed Chrome, uses it, and proves that it sends nothing.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

assert.match(readFileSync('dist-page/index.html', 'utf8'), /Copyright &copy; OASIS Open/);

const address = pathToFileURL(resolve('dist-page/index.html')).href;
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(10_000);
  const requests: string[] = [];
  const problems: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });

  await page.goto(address);
  const query = page.getByLabel('Your query', { exact: true });
  await query.fill('$filter=balance > 1000');
  assert.match((await page.getByRole('status').textContent()) ?? '', /1 mistake/);
  assert.equal(await page.locator('mark').textContent(), '>');
  await page.getByRole('button', { name: 'Fix it' }).click();
  assert.equal(await query.inputValue(), '$filter=balance gt 1000');
  await page.getByText('No mistakes found.').waitFor();

  await page.getByLabel('Service').selectOption('dataverse');
  await query.fill('$skip=5');
  assert.equal(await page.locator('mark').textContent(), '$skip');

  await page.getByLabel('Service').selectOption('');
  await page.getByLabel('Your $metadata file').setInputFiles('test/metadata/dataverse.xml');
  await query.fill('accounts?$select=nme');
  assert.equal(await page.locator('mark').textContent(), 'nme');

  // What somebody else wrote is shown as text, never as part of the page.
  await query.fill('$filter=<img src=x onerror=alert(1)>');
  assert.equal(await page.locator('main img').count(), 0);

  assert.deepEqual(problems, []);
  assert.deepEqual(
    requests.filter((url) => url !== address && !url.startsWith('data:')),
    [],
  );

  // The policy, not only the good will of the script: a request made on purpose is refused.
  const refused = await page.evaluate(`new Promise((done) => {
    document.addEventListener('securitypolicyviolation', (event) => done(event.effectiveDirective));
    setTimeout(done, 5000, 'not refused');
    fetch('https://example.com/').catch(() => {});
  })`);
  assert.equal(refused, 'connect-src');
  console.log('page: works, sent nothing, and its policy refuses a request');
} finally {
  await browser.close();
}
