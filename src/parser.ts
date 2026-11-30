import { readFileSync } from 'node:fs';
import type { FailedTest } from './types.js';

// Playwright prints colour codes inside error messages; they are noise for an LLM.
const ANSI = /\u001b\[[0-9;]*m/g;
export const stripAnsi = (s = ''): string => s.replace(ANSI, '');

/**
 * Removes the absolute project path (Windows or POSIX style) so local usernames and
 * folder names are never sent to the API. Exported for testing.
 */
export function scrubPaths(text: string, cwd: string = process.cwd()): string {
  const variants = new Set([
    `${cwd}\\`,
    `${cwd}/`,
    `${cwd.replaceAll('\\', '/')}/`,
  ]);
  let out = text;
  for (const v of variants) out = out.replaceAll(v, '');
  return out;
}

const MAX_MESSAGE_CHARS = 2000;
const MAX_FRAMES = 6;
const MAX_SNIPPET_CHARS = 900;

// Minimal shape of Playwright's JSON reporter output (only what we read).
interface PwError { message?: string; stack?: string; snippet?: string }
interface PwResult { status: string; duration: number; error?: PwError; errors?: PwError[]; attachments?: { name: string }[] }
interface PwTest { projectName: string; status: 'expected' | 'unexpected' | 'flaky' | 'skipped'; results: PwResult[] }
interface PwSpec { title: string; file: string; line: number; tests: PwTest[] }
interface PwSuite { title: string; file?: string; specs?: PwSpec[]; suites?: PwSuite[] }
interface PwReport { suites?: PwSuite[] }

export function parseReportFile(path: string): FailedTest[] {
  return parseReport(JSON.parse(readFileSync(path, 'utf8')) as PwReport);
}

export function parseReport(report: PwReport): FailedTest[] {
  const out: FailedTest[] = [];
  for (const suite of report.suites ?? []) walk(suite, [], out);
  return out;
}

function walk(suite: PwSuite, parents: string[], out: FailedTest[]): void {
  // The top-level suite of each spec file is titled with the file name; skip it in the path.
  const isFileSuite = suite.title === suite.file;
  const path = isFileSuite || !suite.title ? parents : [...parents, suite.title];

  for (const spec of suite.specs ?? []) {
    for (const test of spec.tests) {
      if (test.status !== 'unexpected' && test.status !== 'flaky') continue;
      const failedResult = pickFailedResult(test);
      if (!failedResult) continue;
      const err = failedResult.error ?? failedResult.errors?.[0];
      out.push({
        id: `${spec.file}:${spec.line}:${test.projectName}`,
        title: [...path, spec.title].join(' › '),
        file: spec.file,
        line: spec.line,
        project: test.projectName,
        status: test.status === 'flaky' ? 'flaky' : 'failed',
        retries: Math.max(0, test.results.length - 1),
        durationMs: failedResult.duration,
        errorMessage: truncate(scrubPaths(stripAnsi(err?.message ?? 'No error message captured')), MAX_MESSAGE_CHARS),
        stackFrames: cleanStack(err?.stack),
        codeSnippet: truncate(scrubPaths(stripAnsi(err?.snippet ?? '')).trimEnd(), MAX_SNIPPET_CHARS),
        attachments: (failedResult.attachments ?? []).map((a) => a.name),
      });
    }
  }
  for (const child of suite.suites ?? []) walk(child, path, out);
}

// For failed tests use the last attempt; for flaky tests use the first failing attempt.
function pickFailedResult(test: PwTest): PwResult | undefined {
  const failing = test.results.filter((r) => r.status === 'failed' || r.status === 'timedOut');
  if (failing.length === 0) return undefined;
  return test.status === 'flaky' ? failing[0] : failing[failing.length - 1];
}

function cleanStack(stack?: string): string[] {
  return scrubPaths(stripAnsi(stack ?? ''))
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.startsWith('at ') && !l.includes('node_modules'))
    .slice(0, MAX_FRAMES);
}

function truncate(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max)}… [truncated]` : s;
}
