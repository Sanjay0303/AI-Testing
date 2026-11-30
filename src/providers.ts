import { DEFAULT_MODEL as CLAUDE_DEFAULT, anthropicComplete, type Complete } from './triage.js';

export type ProviderName = 'anthropic' | 'gemini' | 'ollama';
type Env = Record<string, string | undefined>;

export interface Provider {
  name: ProviderName;
  model: string;
  complete: Complete;
}

export const GEMINI_DEFAULT_MODEL = 'gemini-3.5-flash-lite';
export const OLLAMA_DEFAULT_MODEL = 'llama3.2';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function providerName(env: Env = process.env): ProviderName {
  const raw = (env.LLM_PROVIDER ?? 'anthropic').toLowerCase();
  if (raw === 'anthropic' || raw === 'gemini' || raw === 'ollama') return raw;
  throw new Error(`Unknown LLM_PROVIDER "${raw}". Use anthropic, gemini or ollama.`);
}

/** Model name for a provider. Needs no API key, so --dry-run can use it. */
export function modelFor(name: ProviderName, env: Env = process.env): string {
  if (name === 'gemini') return env.GEMINI_MODEL || GEMINI_DEFAULT_MODEL;
  if (name === 'ollama') return env.OLLAMA_MODEL || OLLAMA_DEFAULT_MODEL;
  return env.CLAUDE_MODEL || CLAUDE_DEFAULT;
}

export function createProvider(env: Env = process.env): Provider {
  const name = providerName(env);
  const model = modelFor(name, env);

  if (name === 'gemini') {
    if (!env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY is not set (free key: https://aistudio.google.com/apikey).');
    return { name, model, complete: geminiComplete(model, env.GEMINI_API_KEY) };
  }
  if (name === 'ollama') {
    return { name, model, complete: ollamaComplete(model, env.OLLAMA_HOST || 'http://localhost:11434') };
  }
  if (!env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set.');
  return { name, model, complete: anthropicComplete(model) };
}

/** Gemini REST API. Free tier is rate limited, so a 429 is retried a couple of times. */
export function geminiComplete(model: string, apiKey: string, opts: { retryDelayMs?: number } = {}): Complete {
  const retryDelayMs = opts.retryDelayMs ?? 20_000;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

  return async (system, user) => {
    const body = JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: user }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0, maxOutputTokens: 1024 },
    });

    for (let attempt = 0; ; attempt++) {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body,
      });
      if (res.status === 429 && attempt < 2) {
        await sleep(retryDelayMs);
        continue;
      }
      if (!res.ok) throw new Error(`Gemini API ${res.status}: ${(await res.text()).slice(0, 300)}`);

      const data = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[];
      };
      const parts = data.candidates?.[0]?.content?.parts ?? [];
      const text = parts.filter((p) => !p.thought).map((p) => p.text ?? '').join('');
      if (!text) throw new Error('Gemini returned no text (possibly blocked or empty response).');
      return text;
    }
  };
}

/** Local Ollama server. No key, no cost, nothing leaves your machine. */
export function ollamaComplete(model: string, host: string): Complete {
  return async (system, user) => {
    const res = await fetch(`${host.replace(/\/$/, '')}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        stream: false,
        format: 'json',
        options: { temperature: 0 },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      }),
    });
    if (!res.ok) throw new Error(`Ollama ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const data = (await res.json()) as { message?: { content?: string } };
    if (!data.message?.content) throw new Error('Ollama returned no content.');
    return data.message.content;
  };
}
