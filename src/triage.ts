import Anthropic from '@anthropic-ai/sdk';
import { buildUserPrompt, SYSTEM_PROMPT } from './prompt.js';
import { TriageSchema } from './schema.js';
import type { FailedTest, Triage, TriageResult } from './types.js';

/** Sends a prompt, returns the raw text reply. Injected so tests never hit the network. */
export type Complete = (system: string, user: string) => Promise<string>;

export const DEFAULT_MODEL = 'claude-sonnet-5-5';

export function anthropicComplete(model = process.env.CLAUDE_MODEL || DEFAULT_MODEL): Complete {
  const client = new Anthropic(); // reads ANTHROPIC_API_KEY from the environment
  return async (system, user) => {
    const msg = await client.messages.create({
      model,
      max_tokens: 600,
      system,
      messages: [{ role: 'user', content: user }],
    });
    return msg.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
  };
}

/** Models sometimes wrap JSON in ```json fences or add a sentence around it. */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : text;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end <= start) throw new Error('No JSON object found in reply');
  return JSON.parse(candidate.slice(start, end + 1));
}

export async function triageOne(failure: FailedTest, complete: Complete): Promise<TriageResult> {
  const basePrompt = buildUserPrompt(failure);
  let prompt = basePrompt;
  let lastError = '';

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const reply = await complete(SYSTEM_PROMPT, prompt);
      const parsed = TriageSchema.safeParse(extractJson(reply));
      if (parsed.success) return { failure, triage: parsed.data as Triage };
      lastError = `Invalid response shape: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`;
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
    }
    // One retry, telling the model what was wrong with its previous reply.
    prompt = `${basePrompt}\n\nYour previous reply was rejected (${lastError}). Reply again with only the JSON object.`;
  }
  return { failure, triage: null, error: lastError };
}

export async function triageAll(
  failures: FailedTest[],
  complete: Complete,
  concurrency = 3,
): Promise<TriageResult[]> {
  const results: TriageResult[] = new Array(failures.length);
  let next = 0;
  const worker = async () => {
    while (next < failures.length) {
      const i = next++;
      results[i] = await triageOne(failures[i], complete);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, failures.length) }, worker));
  return results;
}
