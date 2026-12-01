import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { Category, TriageResult } from './types.js';

// Compares the tool's output with hand-labelled root causes (eval/expected.json).
if (!existsSync('results/triage-results.json')) {
  console.error('results/triage-results.json not found. The triage step has to succeed before eval can run (check its log).');
  process.exit(1);
}
const expected = JSON.parse(readFileSync('eval/expected.json', 'utf8')) as Record<string, Category>;
const results = JSON.parse(readFileSync('results/triage-results.json', 'utf8')) as TriageResult[];

const rows = Object.entries(expected).map(([title, want]) => {
  const got = results.find((r) => r.failure.title === title)?.triage?.category ?? 'NOT_TRIAGED';
  return { title: title.split(' › ').pop() ?? title, want, got, match: want === got };
});

const hits = rows.filter((r) => r.match).length;
const lines = [
  '## Triage accuracy vs. manual labels',
  '',
  '| Test | Expected | AI said | Match |',
  '|---|---|---|---|',
  ...rows.map((r) => `| ${r.title} | ${r.want} | ${r.got} | ${r.match ? 'yes' : 'NO'} |`),
  '',
  `**${hits} of ${rows.length} matched** (${Math.round((hits / rows.length) * 100)}%).`,
  '',
  `_Small sample (${rows.length} labelled failures). Run it several times and record the spread before quoting a number._`,
  '',
];
console.log(lines.join('\n'));
writeFileSync('results/eval-report.md', lines.join('\n'));
