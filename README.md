<div align="center">

# AskMyDocs

**Ask questions about your documents. Get answers you can verify.**

Every answer is generated only from your document, cites the chunks it used, and shows each chunk's real cosine similarity.

[![CI](https://github.com/ayush-s-tomar/intellect-docs-ai/actions/workflows/ci.yml/badge.svg)](https://github.com/ayush-s-tomar/intellect-docs-ai/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/github/license/ayush-s-tomar/intellect-docs-ai)](LICENSE)
[![Live Demo](https://img.shields.io/badge/demo-live-brightgreen)](https://intellect-docs-ai.vercel.app)

![Next.js](https://img.shields.io/badge/Next.js-16-black)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6)
![Supabase](https://img.shields.io/badge/Supabase-pgvector-3ecf8e)
![Groq](https://img.shields.io/badge/LLM-Groq-f55036)
![Cohere](https://img.shields.io/badge/Embeddings-Cohere-39594d)
![Upstash](https://img.shields.io/badge/Rate%20limit-Upstash%20Redis-00e9a3)

**[Live demo](https://intellect-docs-ai.vercel.app)** · **[How it works](#how-it-works)** · **[Eval results](#rag-quality-evaluation)** · **[Run locally](#run-locally)** · **[Limitations](#known-limitations)**

![AskMyDocs demo: upload, ask, get a cited answer, run the eval](assets/askmydocs-demo.gif)

</div>

## Try it in 60 seconds

1. Open the **[live demo](https://intellect-docs-ai.vercel.app)**. No signup.
2. Click **Upload Document** and choose any `.txt`, `.md` or `.pdf` (up to 5 MB). No file handy? Click **Try the sample** in the sidebar to load a fictional company handbook in one click. Try: "How many days of paid leave do I get?" or "Who do I report a lost laptop to?"
3. Select it in the sidebar and click an example question, or ask your own.
4. Open the **Sources** under the answer to see the exact chunks and their cosine similarity.
5. Optional: open `/eval` to run the built-in quality check. Questions run one at a time with live progress. The **retrieval check** on the same page needs no LLM, so it works even when the AI provider is rate-limited.

> The demo runs on free tiers. If the AI provider's daily token limit has been reached, the app says so and recovers the next day.

## At a glance

| | |
| --- | --- |
| **What it is** | A retrieval-augmented (RAG) document Q&A app with cited, traceable answers |
| **Retrieval** | Hybrid: pgvector cosine + Postgres full-text, fused with Reciprocal Rank Fusion |
| **Answering** | Groq `openai/gpt-oss-20b`, streamed, citing `(Chunk N)` |
| **Quality** | Built-in eval: LLM judge plus deterministic checks, reported honestly |
| **Engineering** | 103 unit tests, CI checks on every push, input validation, RLS, rate limiting, dependency audit |
| **Isolation** | Guest sessions plus optional email-link accounts; account scopes are verified server-side |

## Contents

[Features](#features) · [Tech stack](#tech-stack) · [How it works](#how-it-works) · [Engineering decisions](#engineering-decisions) · [Eval](#rag-quality-evaluation) · [Reliability](#reliability) · [Session isolation](#session-isolation) · [Schema](#database-schema) · [Structure](#project-structure) · [Run locally](#run-locally) · [Deployment](#deployment) · [Limitations](#known-limitations) · [Roadmap](#roadmap)

## Why this exists

Most "chat with your PDF" demos either hallucinate past the source or hide why an answer was given. AskMyDocs shows its work: every retrieved chunk is visible with its similarity score, and a built-in eval lets retrieval and prompt changes be regression-tested instead of eyeballed.

## Features

- Upload `.txt`, `.md` or `.pdf` (PDF text is extracted in the browser), up to 5 MB, and pick documents from the sidebar
- Streaming answers rendered as markdown, with `(Chunk N)` citations
- Source cards identify the document, show the exact excerpt and real cosine similarity, and support citation-linked copying
- Broad questions such as summaries or document overviews use the stored upload summary and the first three chunks from each selected document alongside normal retrieval
- Multi-turn follow-ups (the last 6 messages resolve references such as "it")
- Searchable, paginated document library with rename, upload date, byte size, deletion confirmation, and guest-workspace clearing
- One-click sample document, example-question chips, chat export, and an eval dashboard with JSON/CSV export at `/eval`
- Guest workspaces need no signup; optional Supabase email-link accounts persist documents across devices, with clear setup guidance when auth is not configured

## Tech stack

| Layer | Tech |
| --- | --- |
| Frontend | Next.js 16 (App Router), TypeScript, Tailwind CSS 4 |
| LLM | Groq API, `openai/gpt-oss-20b` |
| Embeddings | Cohere `embed-english-light-v3.0` (384-dim), asymmetric query/document encoding |
| Database | Supabase (PostgreSQL + pgvector) |
| Retrieval | Hybrid: pgvector cosine + Postgres full-text, fused with RRF (k = 60) |
| Rate limiting | Upstash Redis (sliding window) |
| Validation | Zod |
| Tests / CI / hosting | Vitest, GitHub Actions, Vercel |

## How it works

```mermaid
flowchart LR
  U["Upload"] --> C["Chunk (~800 chars, 150 overlap)"]
  C --> E1["Cohere embed: search_document"]
  E1 --> DB[("Supabase: chunks + vectors + tsvector")]
  Q["Question"] --> E2["Cohere embed: search_query"]
  E2 --> H["hybrid_search_chunks RPC"]
  DB --> H
  H --> T["Top 5 chunks"]
  T --> L["Groq gpt-oss-20b, streamed"]
  L --> A["Answer with (Chunk N) citations + source cards"]
```

1. **Upload.** `chunker.ts` splits text into sentence-aware chunks (about 800 characters, 150-character overlap). Oversized "sentences" (common in PDF text without punctuation) are split at whitespace or hard-cut, never truncated, and the overlap snaps to a word boundary so a chunk never opens mid-word.
2. **Embed and store.** Each chunk is embedded with `input_type: search_document` and stored with its 384-dimension vector. A generated `tsvector` column keeps full-text search in sync automatically.
3. **Retrieve.** The question is embedded with `input_type: search_query` (Cohere's model is asymmetric). The `hybrid_search_chunks` RPC takes up to 20 candidates from each leg, ranks them separately, fuses the ranks with RRF, and returns the top 5. Every query is scoped to the caller's session and the selected documents.
4. **Answer.** The 5 chunks go to Groq as labelled excerpts. The answer streams back, preceded by a sources event. The same prompt module serves chat and eval, so the eval tests what users get.
5. **Show the work.** The UI renders the markdown answer and the chunk cards with real cosine similarity.

## Engineering decisions

<details>
<summary><b>Retrieval quality</b></summary>

- **Query/document asymmetry.** Questions were once embedded as `search_document`, which quietly degraded retrieval everywhere. They now use `search_query`.
- **Truncation mismatch.** Chunks were stored at about 800 characters but only the first 512 were embedded. The embed limit now exceeds chunk size, and the chunker hard-splits oversized text so nothing is truncated.
- **Mid-word boundaries.** The overlap now snaps to whitespace (including newlines), with a regression test.
- **Hybrid search.** Full-text search catches names and numbers that embed poorly. The full-text leg ORs the query terms: `websearch_to_tsquery` ANDs them, which returns nothing for a natural-language question and silently turns hybrid into vector-only.
- **Honest similarity.** The percentage on each source card is real cosine similarity. It used to show each chunk's share of the RRF score, which is rank-based and nearly identical across the top results.

</details>

<details>
<summary><b>LLM behaviour and eval</b></summary>

- **Reasoning-model token exhaustion.** `gpt-oss-20b` spends part of `max_tokens` on hidden reasoning, so small budgets returned empty answers with no error. This was only visible by logging `finish_reason`. The eval retries once with a larger budget, and the chat route logs abnormal completions and tells the user when a response is empty or cut off.
- **One shared prompt.** Chat and eval build their system prompt from the same module, so the eval measures the prompt users actually get.
- **Refusal wording, measured.** The original prompt made the model answer "Not found" whenever it was unsure. Softening it ("refuse only if nothing relevant exists, otherwise answer partially") moved the numbers question from a repeatable 6 to 9 without breaking the grounding probe.
- **Judge sees the same context.** The judge used to see a truncated slice of the context, so it penalised correct answers. It now sees exactly what the answerer saw.
- **No reward for lazy refusals.** A "not found" answer scores high only on the deliberate grounding probe. On every other question the judge must check whether the context really lacked the answer.
- **Free-tier limits handled.** The eval waits out per-minute 429 hints, stops immediately on the daily token cap with a clear message, and reports a failed judge call as unscored instead of counting it as 0.

</details>

<details>
<summary><b>Reliability and security</b></summary>

- **Zero-downtime model migration** when Groq deprecated `llama-3.1-8b-instant`.
- **Fail-open rate limiter.** A Redis outage (an expired free-tier database) once broke uploads and chat. The limiter now logs and allows the request.
- **Server-side validation.** Upload size and type, empty files, NUL characters, UUID session ids, bounded message length and document-id counts.
- **No internal errors in the browser.** Provider and database error text is logged on the server only. Users see short, fixed messages.
- **Row Level Security enabled** on both tables with no policies. All access goes through server routes using the service-role key (`server-only`), so the browser holds no Supabase key.
- **SSE parsing buffers** until a full event arrives, so a network read that splits an event does not drop text. The parser lives in `lib/sse.ts` with tests.
- **Content-Security-Policy.** `next.config.ts` sets a CSP alongside the other security headers: scripts, styles, images and fonts only from this origin, network calls only to this origin and the configured Supabase URL, no framing and no plugins. `script-src` still allows `'unsafe-inline'` because Next.js hydration and the JSON-LD block are inline; moving to nonces would tighten it.
- **Document text is treated as untrusted.** The answering prompt tells the model never to follow instructions that appear inside the retrieved context. This reduces, but does not eliminate, prompt injection (see Known limitations).
- **One client-IP helper.** `lib/client-ip.ts` resolves the rate-limit key for every route (it used to be duplicated in the chat route). It prefers `x-vercel-forwarded-for`, then `x-real-ip`, then the first `x-forwarded-for` entry.

</details>

## RAG quality evaluation

`/eval` runs 11 generic automated questions against one selected document, one request per question, so a dropped connection loses one question and not the whole run. An LLM judge scores each answer 0 to 10, and deterministic checks run without any LLM:

- `contains_number`: the answer must contain a digit
- `not_found`: for a deliberate grounding probe whose correct answer is "not found"

Open-ended questions report `n/a` rather than a fake pass. A separate deterministic citation check flags explicit `(Chunk N)` references that point outside the retrieved chunk range; this validates range only, not whether a citation semantically supports its claim.

**Measured runs (Oct 2026, one 6-week CAT study guide, re-uploaded between runs):**

| Run | Change | Average |
| --- | --- | --- |
| 1 | Original prompts | 7.1 |
| 2 | Same code, re-run | 8.1 |
| 3 | One shared chat/eval prompt | 8.0 |
| 4 | Softer refusal wording | 8.4 |
| 5 | Exact-term question reworded | 8.9 (7 of 8 scored; 1 judge call failed and was excluded) |
| 6 | Same code, fresh upload | 9.3 (all 8 scored) |

Runs vary by about a point with no code change (runs 1 and 2), so treat the overall number as "roughly 8 to 9 on the current code, about 7 before the prompt and wording changes". The specific changes that held up are the ones that fixed a question that failed every time.

**Per-question scores from run 6 (all 8 scored):**

| Question | Score |
| --- | --- |
| Main topic | 10 |
| Summarize key points | 10 |
| Most important details | 8 |
| Conclusions | 10 |
| Numbers, dates, statistics | 9 |
| Exact term lookup (reworded) | 10 |
| Specific numbers / quantities | 7 |
| Grounding probe (should be "not found") | 10 |

**Note on the exact-term question.** It originally asked for "names, products, or proper nouns". On a study guide the model answered "Not found" every time, although the judge saw acronyms like CAT, VARC and DILR in the context. That is a question-design problem, not retrieval, so it was reworded to "specific terms, acronyms, section names or exam names", and it then scored 8, then 10. The earlier 0s (old wording, runs 1 to 4) are reported here, not hidden.

**How to read these numbers.** They are historical runs from the earlier 8-question set, not a result for the current 11-question set. They are a self-graded regression signal, not a benchmark: the same Groq model family answers and judges, the set is one document, and the digit check cannot tell real quantities from section numbers. Aggregate questions ("list every name") are also a structural limit of top-5 chunk retrieval. The live `/eval` dashboard is the source of truth.

## Retrieval check (no LLM)

`/eval/retrieval` runs 36 questions on the sample handbook, each with a known fact that must appear in a retrieved chunk, and compares hybrid search with vector-only search. It uses only Cohere and Supabase, so it costs no LLM tokens. Several questions are deliberate near-misses for each other (sabbatical vs paid leave, the Pune vs Lisbon office manager, the ethics vs security email), so a retriever has to pick the right chunk rather than any chunk on the topic.

The handbook now has 12 chunks (it had 4 when the numbers below were measured). A unit test (`sample-handbook.test.ts`) checks that every question's fact appears exactly once in the handbook and survives chunking.

**Earlier measurement (22 questions, 4-chunk handbook):**

| Method                           | Hit@1 | Hit@3 | Hit@5 | MRR  |
| -------------------------------- | ----- | ----- | ----- | ---- |
| Hybrid (vector + full-text, RRF) | 100%  | 100%  | 100%  | 1.00 |
| Vector only                      | 86%   | 100%  | 100%  | 0.92 |

Hybrid ranked the right chunk first on 22 of 22 questions; vector-only on 19 of 22 (it ranked paid leave second and both hotel-cap questions third). **Read this carefully:** that handbook was only 4 chunks long, so hit@5 was close to 100% by construction and the gap was 3 questions on one small document. It is evidence that hybrid helps, not a benchmark. The 36-question run on the 12-chunk handbook has not been recorded here yet; the live `/eval/retrieval` page is the source of truth. On the original handbook the LLM-graded eval scored 9.8/10 (8 of 8 scored); that is an easy, clean document, so it is not comparable with the 7.1 to 9.3 runs on the CAT study guide.

## Reliability

| Limit | Value |
| --- | --- |
| Chat | 30 requests/minute per IP |
| Upload | 20 uploads/hour per IP |
| Eval | 40 question evaluations/hour per IP (about 5 full runs; one question = 2 model calls) |

- **Data retention.** A daily Vercel cron (`/api/cron/cleanup`, protected by a secret, fails closed) deletes documents older than 14 days together with their chunks.
- **Fail open.** If Redis is unreachable, the limiter logs and allows the request.
- **Daily provider cap.** When Groq's free daily token limit is reached, chat and eval say so plainly instead of failing with a generic error.
- **Keep-alives.** `/api/health` is pinged by a scheduled GitHub Actions job to keep the Supabase free tier from pausing, and a second job pings Upstash Redis twice a week. GitHub disables scheduled workflows after 60 days without repository activity, so any commit re-arms them.
- **CI.** Every push runs the 103 unit tests, ESLint, `tsc --noEmit`, a dependency audit and a production build.
- **Structured logging.** API routes log JSON including the model `finish_reason`, which is how the silent empty-answer bug was found.
- **Dependencies.** The dependency tree was refreshed to patched Next.js and Zod releases; CI runs `npm audit --audit-level=high` to catch future high-severity advisories.
- **PDF worker.** The locked PDF.js worker is copied into the app's public assets during `dev` and `build`, so browser-side PDF extraction does not depend on `unpkg.com` being reachable at runtime.

## Session isolation

In guest mode, the browser generates a `crypto.randomUUID()` and stores it in `localStorage`. With optional email-link sign-in configured, the server verifies the Supabase cookie and derives an `account:<user UUID>` scope; the client cannot authorize an account by supplying that value. When a guest signs in, its guest documents, chunks and feedback are atomically moved to the account scope. Every read, upload, delete and search is scoped to the resolved owner.

This is a deliberate lightweight-auth tradeoff, with consequences worth stating:

- **The session id is a bearer token.** Anyone holding it can read and delete that session's documents. It is a random UUID, but it is not real authentication.
- **It is sent in an `x-session-id` header**, not the URL, so it does not appear in access logs or browser history. It still lives in `localStorage`, so it is exposed to any script running on the page.

A guest token carries no expiry of its own, and adding one would not add protection: the legacy path accepts a plain session UUID and mints a fresh signed token for it, so the UUID is the real secret. Lifetime is bounded instead by the 14-day cookie `maxAge` and the 14-day document cleanup.

Guest data is a bearer session and expires after 14 days. Account-scoped documents and feedback are excluded from that guest cleanup and persist until explicitly deleted; clearing browser data does not remove the account data. Accounts remain optional, so deployments without the public Supabase publishable key continue in guest mode.

## Database schema

`supabase/schema.sql` is idempotent and recreates the database objects on a fresh project: pgvector, tables, session and file-size metadata, RLS, scoped-list/retrieval indexes, generated `tsvector` and GIN index, hybrid/vector search functions, the transactional `claim_guest_session` function restricted to `service_role`, and grants. Versioned additive updates live in `supabase/migrations/`. There is deliberately no ANN index: every query is filtered to one session and the selected documents first, so an exact scan over that small set is fast and gives exact recall. pgvector remains installed in the `public` schema; moving it needs a separately planned search-function migration.

## Project structure

```
.github/workflows/
  ci.yml                 tests, lint, type-check, build
  keepalive-supabase.yml pings /api/health
  keepalive-redis.yml    pings Upstash
src/
  app/
    page.tsx             workspace UI (components extracted to src/components)
    eval/page.tsx        eval dashboard (one question per request)
    eval/retrieval/page.tsx  LLM-free retrieval check
    api/{chat,upload,documents,eval,health}/route.ts
  components/            account control, assistant renderer, toast viewport
  hooks/useSessionId.ts
  lib/
    chunker.ts           sentence-aware chunking (+ tests)
    embeddings.ts        Cohere, asymmetric
    chunks-repository.ts RPC calls, context labelling, sources
    prompts.ts           the one answering prompt (+ tests)
    groq-errors.ts       per-minute vs daily limit detection (+ tests)
    evalQuestions.ts     eval question set
    evalSummary.ts       eval grading maths (+ tests)
    retrievalEval.ts     retrieval hit-rate cases and maths (+ tests)
    validation.ts        Zod schemas (+ tests)
    ratelimit.ts         Upstash limiters, fail-open helper
    client-ip.ts         rate-limit key from proxy headers (+ tests)
    sse.ts               chat stream parser (+ tests)
    chat-types.ts, chat-export.ts, pdf-extract.ts   helpers extracted from page.tsx
    supabase-admin.ts    server-only service-role client
    api-response.ts, config.ts, env.ts, logger.ts
public/samples/company-handbook.txt   sample document and retrieval-check corpus
supabase/schema.sql
```

## Run locally

Requires Node 20+, a Supabase project, and Groq, Cohere and Upstash accounts (all have free tiers). Authentication is optional; omit its publishable key to keep guest-only mode.

```bash
git clone https://github.com/ayush-s-tomar/intellect-docs-ai.git
cd intellect-docs-ai
npm install
```

1. Run `supabase/schema.sql` in the Supabase SQL editor.
2. Create `.env.local`:

```bash
GROQ_API_KEY=your_groq_key
COHERE_API_KEY=your_cohere_key
NEXT_PUBLIC_SUPABASE_URL=your_supabase_project_url
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key
# Optional: enables email magic-link accounts
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your_supabase_publishable_key
UPSTASH_REDIS_REST_URL=your_upstash_rest_url
UPSTASH_REDIS_REST_TOKEN=your_upstash_rest_token
GUEST_SESSION_SECRET=your_long_random_guest_session_secret
# Optional: set to 1 to skip the 2-sentence summary generated on upload (saves one Groq call per upload)
DISABLE_UPLOAD_SUMMARY=
```

3. Add long random `GUEST_SESSION_SECRET` and `CRON_SECRET` values to `.env.local` (and to Vercel for production). `GUEST_SESSION_SECRET` signs guest workspace tokens; `CRON_SECRET` authenticates scheduled cleanup. For optional authentication, open Supabase **Authentication → Providers → Email** and enable email sign-in. Set the Supabase Site URL to your app origin and add these **Redirect URLs**:
   - `http://localhost:3000/auth/callback`
   - `https://your-production-host/auth/callback`

   The browser sends a magic link; clicking it exchanges the code at `/auth/callback`. Only the public publishable key belongs in `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Keep `SUPABASE_SERVICE_ROLE_KEY` server-only. To enable auth on an existing project, run the updated `supabase/schema.sql` and the latest migration in `supabase/migrations/` so the restricted claim and atomic workspace functions are created. Account data is retained until deleted; guest documents expire after 14 days.

   If the sign-in dialog says email sign-in is not enabled, the deployment is missing its Supabase URL or public publishable key, or the Email provider / callback redirect is not configured. Add the public settings to the hosting environment, allow the exact production `/auth/callback` URL in Supabase, and redeploy. A failed or expired magic link returns to a dialog with a retry message.

4. Start the app and run the checks:

```bash
npm run dev      # http://localhost:3000
npm test         # 103 unit tests
npm run lint
npx tsc --noEmit
npm audit --audit-level=high
npm run build
```

`SUPABASE_SERVICE_ROLE_KEY` is server-only and must never be exposed to the browser, and it must be the **service_role** key, not the anon key. `NEXT_PUBLIC_SUPABASE_URL` is just the project URL, not a secret.

## Deployment

Deployed on Vercel. Set the required environment variables above in the project settings, including `GUEST_SESSION_SECRET` and `CRON_SECRET`. The cleanup processes up to 4,000 expired documents per run; its logs report when a larger backlog may remain for the next daily run. For optional account mode, also set `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, enable Supabase Email auth, and add the production `/auth/callback` URL to Supabase Redirect URLs. For the Supabase keep-alive, add a repository secret `APP_HEALTH_URL` pointing at `/api/health`, and add `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` as repository secrets for the Redis keep-alive.

## Known limitations

- Aggregate questions ("list every name in the document") need more than top-5 chunk retrieval can provide.
- The eval is still self-graded and run against one document at a time; scores vary by about a point between runs. Citation range checks do not verify semantic support.
- The free Groq tier caps usage at a daily token limit; each eval run uses a large share of it, so the demo can be unavailable until the next day.
- Guest sessions now use server-signed, HttpOnly-cookie-backed tokens that prevent forged or modified workspace scopes; a stolen valid token remains bearer access and guest documents expire after 14 days. Optional account scopes require a verified Supabase cookie and persist until deletion.
- Retrieved document text goes into the model's prompt. The prompt tells the model to ignore instructions inside it, but a hostile document could still try to steer an answer; answers stay limited to what the document says and are shown with their source chunks so they can be checked.
- Rate limiting identifies clients by IP from proxy headers. That is reliable on Vercel, which sets them; behind any other proxy, make sure it overwrites `x-vercel-forwarded-for`, `x-real-ip` and `x-forwarded-for`, or a client can choose its own limit key.
- Every upload also makes one Groq call for the document summary, which counts against the free daily token limit. Set `DISABLE_UPLOAD_SUMMARY=1` to turn that off; uploads work either way.
- PDF text extraction happens in the browser, so scanned (image-only) PDFs are not supported. The PDF.js worker is self-hosted by the build.

## Roadmap

- [x] One answering prompt shared by chat and eval
- [x] A retrieval check with known facts (hit@k, MRR), measured separately from the LLM
- [ ] A larger eval set with expected answers for the LLM-graded questions
- [ ] A non-self-graded quality check (a different model family as judge)
- [x] Session id moved from the query string to a request header
- [x] Expire documents after 14 days (daily cron)
- [ ] Multi-document Q&A with per-document attribution
- [x] Optional email-link accounts so documents persist across devices

## License

MIT. See [LICENSE](LICENSE).

## Author

Ayush Singh Tomar: [GitHub](https://github.com/ayush-s-tomar) · [LinkedIn](https://linkedin.com/in/ayushsinghtomar) · [Portfolio](https://ayush-s-tomar.vercel.app)

See also: SalesAgent, an autonomous B2B lead-research and outreach agent, and resume-screener-lora, a LoRA fine-tuned resume screening model.
