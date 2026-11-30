import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createProvider, geminiComplete, modelFor, ollamaComplete, providerName } from '../src/providers.js';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

test('provider defaults to anthropic and rejects unknown names', () => {
  assert.equal(providerName({}), 'anthropic');
  assert.equal(providerName({ LLM_PROVIDER: 'GEMINI' }), 'gemini');
  assert.throws(() => providerName({ LLM_PROVIDER: 'openai' }), /Unknown LLM_PROVIDER/);
});

test('model names come from env with sensible defaults', () => {
  assert.equal(modelFor('gemini', {}), 'gemini-3.5-flash-lite');
  assert.equal(modelFor('gemini', { GEMINI_MODEL: 'x' }), 'x');
  assert.equal(modelFor('ollama', {}), 'llama3.2');
});

test('createProvider explains which key is missing', () => {
  assert.throws(() => createProvider({ LLM_PROVIDER: 'gemini' }), /GEMINI_API_KEY/);
  assert.throws(() => createProvider({}), /ANTHROPIC_API_KEY/);
  assert.equal(createProvider({ LLM_PROVIDER: 'ollama' }).name, 'ollama'); // no key needed
});

test('gemini: sends system + user prompt with key in header, returns text', async () => {
  let seen: { url: string; headers: Record<string, string>; body: any } | undefined;
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    seen = { url, headers: init.headers as Record<string, string>, body: JSON.parse(init.body as string) };
    return json({ candidates: [{ content: { parts: [{ text: '{"ok":' }, { text: 'true}' }] } }] });
  }) as typeof fetch;

  const out = await geminiComplete('gemini-test', 'KEY123')('SYS', 'USER');
  assert.equal(out, '{"ok":true}');
  assert.match(seen!.url, /models\/gemini-test:generateContent$/);
  assert.equal(seen!.headers['x-goog-api-key'], 'KEY123');
  assert.ok(!seen!.url.includes('KEY123'), 'key must not be in the URL');
  assert.equal(seen!.body.systemInstruction.parts[0].text, 'SYS');
  assert.equal(seen!.body.contents[0].parts[0].text, 'USER');
});

test('gemini: ignores "thought" parts', async () => {
  globalThis.fetch = (async () =>
    json({ candidates: [{ content: { parts: [{ text: 'thinking...', thought: true }, { text: '{"a":1}' }] } }] })) as typeof fetch;
  assert.equal(await geminiComplete('m', 'k')('s', 'u'), '{"a":1}');
});

test('gemini: retries a 429 then succeeds', async () => {
  let calls = 0;
  globalThis.fetch = (async () => {
    calls++;
    return calls === 1 ? json({ error: 'slow down' }, 429) : json({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] });
  }) as typeof fetch;
  assert.equal(await geminiComplete('m', 'k', { retryDelayMs: 1 })('s', 'u'), 'ok');
  assert.equal(calls, 2);
});

test('gemini: gives up after repeated 429 and surfaces the status', async () => {
  let calls = 0;
  globalThis.fetch = (async () => (calls++, json({ error: 'quota' }, 429))) as typeof fetch;
  await assert.rejects(() => geminiComplete('m', 'k', { retryDelayMs: 1 })('s', 'u'), /Gemini API 429/);
  assert.equal(calls, 3);
});

test('gemini: empty response is an error, not an empty string', async () => {
  globalThis.fetch = (async () => json({ candidates: [] })) as typeof fetch;
  await assert.rejects(() => geminiComplete('m', 'k')('s', 'u'), /no text/);
});

test('ollama: posts to /api/chat and returns message content', async () => {
  let seen: { url: string; body: any } | undefined;
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    seen = { url, body: JSON.parse(init.body as string) };
    return json({ message: { content: '{"x":1}' } });
  }) as typeof fetch;
  const out = await ollamaComplete('llama3.2', 'http://localhost:11434/')('SYS', 'USER');
  assert.equal(out, '{"x":1}');
  assert.equal(seen!.url, 'http://localhost:11434/api/chat');
  assert.equal(seen!.body.stream, false);
  assert.equal(seen!.body.messages[0].role, 'system');
});

test('ollama: connection refused surfaces a clear error', async () => {
  globalThis.fetch = (async () => {
    throw new TypeError('fetch failed');
  }) as typeof fetch;
  await assert.rejects(() => ollamaComplete('m', 'http://localhost:11434')('s', 'u'), /fetch failed/);
});
