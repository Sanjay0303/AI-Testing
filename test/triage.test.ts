import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractJson, triageOne, triageAll } from '../src/triage.js';
import { parseReportFile } from '../src/parser.js';
import { renderMarkdown } from '../src/report.js';
import { buildUserPrompt } from '../src/prompt.js';

const [failure] = parseReportFile('fixtures/sample-report.json');
const good = JSON.stringify({
  category: 'LOCATOR_CHANGE',
  confidence: 'high',
  reasoning: 'Timed out waiting for #login-btn.',
  suggestedNextStep: 'Check the current id of the login button.',
});

test('extractJson handles fenced and chatty replies', () => {
  assert.deepEqual(extractJson('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(extractJson('Sure! Here you go: {"a":1} Hope it helps.'), { a: 1 });
  assert.throws(() => extractJson('no json here'));
});

test('triageOne returns a validated result', async () => {
  const r = await triageOne(failure, async () => good);
  assert.equal(r.triage?.category, 'LOCATOR_CHANGE');
});

test('triageOne retries once when the first reply is invalid', async () => {
  let calls = 0;
  const r = await triageOne(failure, async (_s, user) => {
    calls++;
    if (calls === 1) return '{"category":"MADE_UP"}';
    assert.match(user, /previous reply was rejected/);
    return good;
  });
  assert.equal(calls, 2);
  assert.equal(r.triage?.confidence, 'high');
});

test('triageOne gives up gracefully after two invalid replies', async () => {
  let calls = 0;
  const r = await triageOne(failure, async () => (calls++, 'not json'));
  assert.equal(calls, 2);
  assert.equal(r.triage, null);
  assert.ok(r.error);
});

test('triageOne survives an API error', async () => {
  const r = await triageOne(failure, async () => {
    throw new Error('429 rate limited');
  });
  assert.equal(r.triage, null);
  assert.match(r.error ?? '', /429/);
});

test('triageAll keeps input order and respects concurrency', async () => {
  const all = parseReportFile('fixtures/sample-report.json');
  let active = 0;
  let peak = 0;
  const results = await triageAll(
    all,
    async () => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 10));
      active--;
      return good;
    },
    2,
  );
  assert.deepEqual(results.map((r) => r.failure.id), all.map((f) => f.id));
  assert.ok(peak <= 2);
});

test('prompt never contains an expected-label hint', () => {
  const p = buildUserPrompt(failure);
  assert.ok(!/LOCATOR_CHANGE|TEST_DATA|PRODUCT_DEFECT|ENVIRONMENT/.test(p));
});

test('markdown report escapes pipes and handles untriaged rows', async () => {
  const ok = await triageOne(failure, async () => good.replace('Check', 'Check a|b'));
  const bad = { failure, triage: null, error: 'boom' };
  const md = renderMarkdown([ok, bad], { model: 'test-model', skipped: 3 });
  assert.match(md, /a\\\|b/);
  assert.match(md, /not triaged/);
  assert.match(md, /3 more were skipped/);
  assert.match(renderMarkdown([], { model: 'x', skipped: 0 }), /No failed tests/);
});

test('prompt includes the test code snippet', () => {
  assert.match(buildUserPrompt(failure), /Test code around the failing line:/);
});
