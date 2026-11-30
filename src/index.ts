import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseReportFile } from './parser.js';
import { SYSTEM_PROMPT, buildUserPrompt } from './prompt.js';
import { renderMarkdown, writeSummary } from './report.js';
import { createProvider, modelFor, providerName } from './providers.js';
import { triageAll, type Complete } from './triage.js';

export interface RunOptions {
  reportPath: string;
  outDir: string;
  maxFailures: number;
  model: string;
}

export async function run(opts: RunOptions, complete: Complete) {
  const all = parseReportFile(opts.reportPath);
  const failures = all.slice(0, opts.maxFailures);
  const skipped = all.length - failures.length;

  const results = await triageAll(failures, complete);

  mkdirSync(opts.outDir, { recursive: true });
  writeFileSync(join(opts.outDir, 'triage-results.json'), JSON.stringify(results, null, 2));
  writeSummary(renderMarkdown(results, { model: opts.model, skipped }), join(opts.outDir, 'triage-summary.md'));
  return results;
}

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

async function main() {
  try {
    process.loadEnvFile('.env'); // local runs; in CI the key comes from GitHub Secrets
  } catch {
    /* no .env file, fine */
  }
  const opts: RunOptions = {
    reportPath: arg('report', 'results/report.json'),
    outDir: arg('out', 'results'),
    maxFailures: Number(arg('max', process.env.MAX_FAILURES ?? '20')),
    model: `${providerName()} / ${modelFor(providerName())}`,
  };

  if (process.argv.includes('--dry-run')) {
    // Shows exactly what would be sent. No API key needed, no network call, no cost.
    const failures = parseReportFile(opts.reportPath).slice(0, opts.maxFailures);
    console.log(`DRY RUN: ${failures.length} failure(s) would be sent to ${opts.model}\n`);
    console.log('--- SYSTEM PROMPT ---\n' + SYSTEM_PROMPT + '\n');
    for (const f of failures) console.log(`--- USER PROMPT: ${f.title} ---\n${buildUserPrompt(f)}\n`);
    return;
  }

  let provider;
  try {
    provider = createProvider();
  } catch (e) {
    console.error(`${e instanceof Error ? e.message : e}\nSet the key in .env (local) or GitHub Secrets (CI), or use --dry-run.`);
    process.exit(1);
  }

  const results = await run(opts, provider.complete);
  const ok = results.filter((r) => r.triage).length;
  console.log(`Triaged ${ok}/${results.length} failures. Output in ${opts.outDir}/`);
}

// Only run main() when executed directly, not when imported by tests.
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
