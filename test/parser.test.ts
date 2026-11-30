import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseReportFile, stripAnsi } from '../src/parser.js';

const failures = parseReportFile('fixtures/sample-report.json');

test('extracts failed and flaky tests, ignores passing ones', () => {
  assert.equal(failures.length, 4);
  assert.equal(failures.filter((f) => f.status === 'failed').length, 3);
  assert.equal(failures.filter((f) => f.status === 'flaky').length, 1);
  assert.ok(!failures.some((f) => f.title.includes('standard user can log in')));
});

test('builds the title from describe blocks without the file name', () => {
  const f = failures.find((x) => x.title.includes('login button'));
  assert.equal(f?.title, 'Checks that are expected to fail › user signs in with the login button');
});

test('reports retries and keeps the error text', () => {
  const f = failures.find((x) => x.title.includes('login button'));
  assert.equal(f?.retries, 1);
  assert.match(f?.errorMessage ?? '', /#login-btn/);
});

test('strips ANSI colour codes from error messages', () => {
  for (const f of failures) assert.ok(!/\u001b\[/.test(f.errorMessage), f.title);
  assert.equal(stripAnsi('\u001b[31mred\u001b[39m'), 'red');
});

test('keeps only project stack frames', () => {
  for (const f of failures) {
    assert.ok(f.stackFrames.length <= 6);
    assert.ok(f.stackFrames.every((l) => l.startsWith('at ') && !l.includes('node_modules')));
  }
});

test('flaky test uses its first failing attempt', () => {
  const f = failures.find((x) => x.status === 'flaky');
  assert.ok(f);
  assert.ok(f.errorMessage.length > 0);
});

import { scrubPaths } from '../src/parser.js';

test('scrubPaths removes a Windows project path (backslashes)', () => {
  const cwd = 'C:\\Users\\someone\\Downloads\\proj';
  const text = 'at C:\\Users\\someone\\Downloads\\proj\\e2e\\broken.spec.ts:12:38';
  const out = scrubPaths(text, cwd);
  assert.equal(out, 'at e2e\\broken.spec.ts:12:38');
  assert.ok(!out.includes('someone'));
});

test('scrubPaths handles forward-slash variants of a Windows path and POSIX paths', () => {
  assert.equal(scrubPaths('at C:/Users/someone/proj/e2e/a.spec.ts:1:1', 'C:\\Users\\someone\\proj'), 'at e2e/a.spec.ts:1:1');
  assert.equal(scrubPaths('at /home/ci/work/proj/e2e/a.spec.ts:1:1', '/home/ci/work/proj'), 'at e2e/a.spec.ts:1:1');
});

test('captures the code snippet without colour codes', () => {
  const f = failures.find((x) => x.title.includes('login button'));
  assert.ok((f?.codeSnippet.length ?? 0) > 0);
  assert.ok(!/\u001b\[/.test(f?.codeSnippet ?? ''));
  assert.ok(!f?.codeSnippet.includes('/home/claude'));
});
