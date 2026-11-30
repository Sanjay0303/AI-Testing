import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run } from '../src/index.js';

test('run() writes JSON results and a markdown summary end to end', async () => {
  const outDir = mkdtempSync(join(tmpdir(), 'triage-'));
  const results = await run(
    { reportPath: 'fixtures/sample-report.json', outDir, maxFailures: 2, model: 'stub' },
    async () =>
      JSON.stringify({ category: 'TIMING', confidence: 'low', reasoning: 'stub', suggestedNextStep: 'stub' }),
  );
  assert.equal(results.length, 2);
  const json = JSON.parse(readFileSync(join(outDir, 'triage-results.json'), 'utf8'));
  assert.equal(json.length, 2);
  const md = readFileSync(join(outDir, 'triage-summary.md'), 'utf8');
  assert.match(md, /2 more were skipped/);
});
