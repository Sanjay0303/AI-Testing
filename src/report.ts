import { appendFileSync, writeFileSync } from 'node:fs';
import type { TriageResult } from './types.js';

const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');

export function renderMarkdown(results: TriageResult[], meta: { model: string; skipped: number }): string {
  if (results.length === 0) return '## AI failure triage\n\nNo failed tests in this run.\n';

  const lines: string[] = [
    '## AI failure triage',
    '',
    `${results.length} failing test(s) triaged with \`${meta.model}\`.` +
      (meta.skipped > 0 ? ` ${meta.skipped} more were skipped (MAX_FAILURES limit).` : ''),
    '',
    '| Test | Likely cause | Confidence | Suggested next step |',
    '|---|---|---|---|',
  ];

  for (const r of results) {
    const t = r.triage;
    lines.push(
      t
        ? `| ${cell(r.failure.title)}${r.failure.status === 'flaky' ? ' (flaky)' : ''} | ${t.category} | ${t.confidence} | ${cell(t.suggestedNextStep)} |`
        : `| ${cell(r.failure.title)} | not triaged | - | ${cell(r.error ?? 'unknown error')} |`,
    );
  }

  lines.push('', '### Details', '');
  for (const r of results) {
    lines.push(
      `<details><summary>${cell(r.failure.title)}</summary>`,
      '',
      r.triage ? `**Reasoning:** ${r.triage.reasoning}` : `**Triage failed:** ${r.error}`,
      '',
      `**Error:** \`${r.failure.errorMessage.split('\n')[0].slice(0, 300)}\``,
      '',
      `Location: \`${r.failure.file}:${r.failure.line}\``,
      '',
      '</details>',
      '',
    );
  }

  lines.push('_AI classifications are hints for a human reviewer, not verdicts._', '');
  return lines.join('\n');
}

export function writeSummary(markdown: string, outFile: string): void {
  writeFileSync(outFile, markdown);
  // Inside GitHub Actions this file renders on the run's summary page.
  const stepSummary = process.env.GITHUB_STEP_SUMMARY;
  if (stepSummary) appendFileSync(stepSummary, `${markdown}\n`);
}
