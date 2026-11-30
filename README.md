# AI-Assisted Test Failure Triage (Playwright + LLM)

A small TypeScript tool that reads a Playwright JSON report, sends each failed test to an LLM (Gemini free tier, a local Ollama model, or the Claude API), and publishes a **likely root cause + suggested next step** for every failure to the GitHub Actions job summary.

It is meant to speed up the first look at a red pipeline. It does not replace an engineer: every result is a hint for a human reviewer.

## How it works

```mermaid
flowchart LR
  A[Playwright run] -->|results/report.json| B[parser.ts]
  B -->|failed + flaky tests<br/>ANSI stripped, stack trimmed| C[prompt.ts]
  C --> D[LLM provider<br/>Gemini / Ollama / Claude]
  D -->|JSON reply| E[Zod validation<br/>1 retry if invalid]
  E --> F[triage-results.json]
  E --> G[GitHub Actions<br/>job summary]
  F --> H[eval.ts<br/>vs manual labels]
```

Categories: `LOCATOR_CHANGE`, `TIMING`, `TEST_DATA`, `ENVIRONMENT`, `PRODUCT_DEFECT`, `UNCLEAR`.

## Project layout

| Path | Purpose |
|---|---|
| `e2e/stable.spec.ts` | 6 tests against [saucedemo.com](https://www.saucedemo.com) that should pass |
| `e2e/broken.spec.ts` | 5 tests that fail on purpose, one per failure category |
| `src/parser.ts` | Reads Playwright's JSON report and extracts failed/flaky tests |
| `src/prompt.ts` | System prompt and per-failure prompt |
| `src/triage.ts` | JSON extraction, Zod validation, one retry, bounded concurrency, Claude client |
| `src/providers.ts` | Provider switch: Gemini (REST, with 429 retry), Ollama (local), Claude |
| `src/report.ts` | Markdown summary and GitHub job summary output |
| `src/eval.ts` | Compares the AI's category with hand-labelled root causes |
| `eval/expected.json` | The manual labels. Kept out of the prompt on purpose |
| `test/` | Unit tests (no network, no API key needed) |

## Quick start

```bash
npm ci
npx playwright install chromium
cp .env.example .env          # choose a provider and add its key (see below)

npm run test:e2e              # produces results/report.json (some tests fail on purpose)
npm run triage:dry            # prints exactly what would be sent, no API call, no cost
npm run triage                # calls the LLM, writes results/triage-summary.md
npm run eval                  # accuracy vs. the manual labels
```

### Choosing a provider (`LLM_PROVIDER` in `.env`)

| Provider | Cost | Setup |
|---|---|---|
| `gemini` | Free tier (limits set by Google and can change) | Create a key at https://aistudio.google.com/apikey and set `GEMINI_API_KEY` |
| `ollama` | Free, runs locally, nothing leaves your machine | Install Ollama, run `ollama pull llama3.2`, set `LLM_PROVIDER=ollama` |
| `anthropic` | Paid API credit | Set `ANTHROPIC_API_KEY` |

Model names are configurable (`GEMINI_MODEL`, `OLLAMA_MODEL`, `CLAUDE_MODEL`). Check each provider's docs for current names.

In CI, add the matching secret (`GEMINI_API_KEY` or `ANTHROPIC_API_KEY`) under **Settings > Secrets and variables > Actions**, and optionally a variable `LLM_PROVIDER`. Ollama is for local runs only.

> Free tiers may use prompts to improve the provider's products. Only demo data (saucedemo.com) is used here. Never point this at confidential logs.

## Design decisions

- **Structured output, validated.** The model must reply with JSON, which is checked against a Zod schema. An invalid reply gets one retry that includes the validation error. After that the failure is shown as "not triaged" instead of crashing the pipeline.
- **Small, cleaned input.** Colour codes are stripped, stack traces keep only project frames (max 6), messages are capped at 2,000 characters, and a short code snippet around the failing line is included (as an engineer would look at it). Local absolute paths (including Windows usernames and folders) are removed before anything is sent. This keeps cost and noise down and avoids sending machine-specific data.
- **Failure text is treated as untrusted.** The system prompt tells the model to ignore instructions inside error messages (error text can contain page content).
- **Labels stay out of the prompt.** The expected categories live in `eval/expected.json` only, so the evaluation is not contaminated.
- **Never fails the build.** Triage problems (API error, bad JSON) are reported per test. The job summary is still written.
- **Cost control.** `MAX_FAILURES` (default 20) caps the number of API calls per run, and concurrency is limited to 3.
- **Provider-agnostic.** The model call is a plain function, so Gemini, Ollama and Claude are interchangeable adapters. All unit tests use stubs or a fake `fetch`, so no key or network is needed.

## Results

> Fill this in from your own runs. Do not quote numbers you have not measured.

| Run | Date | Provider / model | Matches | Notes |
|---|---|---|---|---|
| 1 |  |  | _ / 5 |  |
| 2 |  |  | _ / 5 |  |
| 3 |  |  | _ / 5 |  |

Add a screenshot of the GitHub Actions job summary here.

## Limitations

- Five labelled failures is a tiny sample, so accuracy figures are only indicative.
- `PRODUCT_DEFECT` is the hardest label. The model cannot know the intended product behaviour, so a wrong test expectation can look like a product bug (and the other way around).
- The tool sees the error and stack, not the DOM, trace or screenshot, so it can miss causes that only show up visually.
- Do not point this at confidential logs. Error messages and URLs are sent to a third-party API.

## What I learned

> Write 3 or 4 honest sentences here after you have run it (for example: which category the model got wrong and why, what you changed in the prompt, what you would add next).
