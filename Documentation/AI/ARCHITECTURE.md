# Study-assistant architecture and model selection

## Layers and component interaction

```mermaid
flowchart TD
  UI[Angular UI: settings, materials, generation dialog, quiz runner] -->|Application JWT; /api| API[NestJS controllers + strict schemas]
  API --> Domain[Materials, quiz generation, notes, attempts services]
  Domain --> DB[(PostgreSQL: ownership, metadata, jobs, encrypted credentials, drafts, attempts)]
  Domain --> Storage[(Private object storage: original, extracted text, Markdown)]
  Domain --> Completion[CompletionsService: limits, per-user gate, provider errors]
  Completion --> Settings[AiSettingsService + AES-GCM credential cipher]
  Settings --> DB
  Completion -->|HTTPS; official origin; text messages; JSON mode| OpenAI[OpenAI Chat Completions]
  Worker[ExtractionWorker: database polling] --> DB
  Worker --> Storage
  Worker --> Tika[Tika parser: local service or protected Heroku gateway]
  Tika -->|UTF-8 extracted text| Worker
```

Controllers validate shape/authentication; domain services enforce ownership,
READY status and business rules. Provider integration is confined to
`Backend/src/infrastructure/ai/completions.service.ts`. Repository publication
transactions keep generation job state and metadata consistent. Object storage
holds document bodies; PostgreSQL holds their keys and relational metadata.

## Source and generation lifecycle

1. Upload accepts PDF, DOCX, DOC, PPTX, PPT, TXT, MD and CSV, validates size, extension, MIME and signatures,
   stores the original privately and enqueues EXTRACT_TEXT.
2. A poller claims one job at a time per process; atomic database claims support
   multiple pollers. It decodes UTF-8 text directly or requests Office and PDF text from Tika, bounds output to 20 MiB, strips
   NUL characters and whitespace, then saves extracted text and marks READY.
3. Quiz/note generation uses only the authenticated user's owned READY material.
   The caller supplies options/title, not source content, URLs or custom prompts.
4. Services reject blank/oversized text, resolve the saved credential/model,
   compose task instructions and reserve a RUNNING generation job.
5. CompletionsService sends system/user messages, `store:false`, JSON mode and a
   token ceiling. Awaited asynchronous I/O does not block the Node event loop,
   but the HTTP request remains open until generation finishes.
6. The result must finish normally, not be refused, fit the 1 MiB raw-output cap,
   parse as JSON and pass its strict Zod schema plus domain checks.
7. Quiz questions/options publish transactionally. Notes write a fresh private
   Markdown object, then publish metadata/job success together; uncertain commit
   recovery fences the job before deciding whether cleanup is safe.
8. Failures are sanitized; no partial quiz/note is intentionally published.
   Generation status is visible via material jobs. Interrupted RUNNING work is
   marked FAILED after 15 minutes by recovery when the poller is enabled.

Extraction is background work. Quiz/note generation is request-bound, not an
asynchronous queue API. A stored job does not itself make the request asynchronous.
There is no automatic retry/fallback, and retrying an ambiguous POST can duplicate
completed work. Inspect saved resources/jobs before retrying.

## Model choice and reasoning

Users choose one saved OpenAI text/chat model for their account. The application
does not mandate a global model, compare models dynamically or switch by task.
Both quiz and note generation use that saved selection. Smaller capable models
may be appropriate for simple short documents; model quality, latency, limits and
cost must be evaluated using the actual catalog/account, not assumed from a name.

This integration was chosen because it supports authenticated text inference,
JSON responses and a live model catalog while allowing the application to own
validation, persistence and UX. Per-user billing avoids distributing one shared
provider key. The frontend calls only the backend; provider keys are decrypted
only server-side for requests. No ChatGPT subscription/OAuth gateway is involved.

Models.list supplies IDs, not complete modality/JSON-mode compatibility metadata.
The source policy in `model-catalog.ts` conservatively admits selected current
GPT chat aliases and excludes dated snapshots and specialist variants. It is an
ID policy, not capability discovery or a guarantee of inference access. Aliases
can change upstream; store the selected ID with evaluation evidence and retest
after provider changes. Do not invent a pinned model/version benchmark.

The provider origin is deliberately fixed to `https://api.openai.com/v1` to avoid
user-supplied credential destinations. The default provider timeout is 45 seconds;
catalog and connection test use 10 seconds. Automatic provider retries are disabled.
These are operational ceilings, not performance guarantees.

## Context, persistence and concurrency

The complete extracted text plus task/system/schema instructions must fit
LLM_MAX_CONTEXT_CHARS. Oversized input is rejected, not silently truncated,
chunked, summarized, retrieved or compressed. Character count is not token count;
the selected model may still have a smaller usable context.

Each generation is independent; previous notes/quizzes are not inserted into a
conversation. Saved settings, materials, quiz drafts, attempts and notes persist
across sessions, but there is no chat-message history. Quiz drafts store answers
and revisions, not conversational memory or adaptive tutoring preferences.

An in-process Set permits one active generation completion per user per backend
instance. Different users can initiate independent asynchronous calls; database
partial unique indexes prevent duplicate active generation per material/type
across instances. This is not a distributed user quota or proof of ten-user
throughput. The protected Tika gateway separately permits one extraction at a
time, and settings/test calls have their own throttles.

See [prompts](PROMPTS.md), [API](API.md),
[failure/security boundaries](SECURITY_AND_LIMITATIONS.md) and
[performance evaluation](DEVELOPMENT_AND_BENCHMARKS.md).
