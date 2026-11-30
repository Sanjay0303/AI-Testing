export const CATEGORIES = [
  'LOCATOR_CHANGE',
  'TIMING',
  'TEST_DATA',
  'ENVIRONMENT',
  'PRODUCT_DEFECT',
  'UNCLEAR',
] as const;

export type Category = (typeof CATEGORIES)[number];

export interface FailedTest {
  id: string;
  title: string; // describe blocks + test title, joined with " › "
  file: string;
  line: number;
  project: string;
  status: 'failed' | 'flaky'; // flaky = failed first, passed on retry
  retries: number;
  durationMs: number;
  errorMessage: string;
  stackFrames: string[]; // cleaned, project-only frames
  codeSnippet: string; // few lines of test code around the failing line (from Playwright)
  attachments: string[]; // names only, e.g. "trace", "screenshot"
}

export interface Triage {
  category: Category;
  confidence: 'low' | 'medium' | 'high';
  reasoning: string;
  suggestedNextStep: string;
}

export interface TriageResult {
  failure: FailedTest;
  triage: Triage | null;
  error?: string; // set when triage could not be completed
}
