# Extending and evaluating the assistant

## Where to change behavior

| Concern | Source |
| --- | --- |
| Shared system wrapper, limits, OpenAI calls/errors | `Backend/src/infrastructure/ai/completions.service.ts` |
| Supported text-model ID policy | `Backend/src/infrastructure/ai/model-catalog.ts` |
| Quiz options/schema/task prompt | `Backend/src/modules/quizzes/quiz-generation.schemas.ts`, `quiz-generation.service.ts` |
| Note schema/task prompt/publication | `Backend/src/modules/study-guides/study-guide-generation.schemas.ts`, `study-guide-generation.service.ts`, repository |
| Key encryption/storage/settings HTTP | `Backend/src/infrastructure/ai/api-key-cipher.ts`, `Backend/src/modules/ai-settings/` |
| Settings UI/state/catalog | `Frontend/src/app/features/settings/` and repositories/store |
| Workspace study-note generation UI | `Frontend/src/app/shared/components/generate-study-note-dialog.component.ts`, workspace page, study-guides repository/service |
| File extraction and recovery | `Backend/src/modules/processing-jobs/` |

## Add or change a prompt

1. Define the learning task and factual boundaries. Decide which caller options
   are supported; do not add a raw arbitrary prompt field unintentionally.
2. Change the task-specific strict request/output Zod schemas, then task prompt.
   Keep source content separated from instructions and never interpolate secrets.
3. Use CompletionsService rather than making provider calls in a controller/UI.
   Account for the full system/schema/task/source budget before job reservation.
4. Add success, invalid input, blank/long source, wrong count/type, injection-like
   source, Unicode, provider failure/refusal and malformed-output tests. Mock
   inference for deterministic contract tests; live outputs are evaluations.
5. Preserve ownership rules, job uniqueness, atomic publication and ambiguous
   commit recovery. For new note-like storage, prevent cleanup racing a commit.
6. If adding a new endpoint, update decorators/examples and regenerate OpenAPI;
   update this prompt catalog and user guide so docs match the exact shipped text.
7. Evaluate real outputs separately for grounding/coverage/quality; a green schema
   test is not a quality benchmark. Treat live evaluation as explicitly billable.

For new model families, review endpoint/JSON-mode compatibility and access rather
than merely widening the regex. Extend catalog tests, then run account-specific
inference tests. Models.list availability alone does not guarantee generation.
No fallback should silently send a user's key/source to another provider.

## Relevant verification commands

From Backend:

```sh
npm run lint
npm run format:check
npm run typecheck
npm test
npm run test:cov
npm run test:e2e
npm run test:ai-settings
npm run docs:check
```

The disposable AI-settings HTTP test uses mocked provider/storage and real
PostgreSQL transactions; it creates/deletes its own database. E2E and migration
checks need a database. Tests cover encryption, text catalog, safe provider
errors, generated quiz validation, notes/publication/recovery and settings UI
state through their respective suites. Frontend verification uses lint, format,
types, `npm run test:ci` and build. No live OpenAI charges are required for these
mocked checks; consult scripts before running any manual provider test.

## Performance and quality evidence

The most recent preceding backend verification recorded 292 unit tests passing,
not an AI latency/concurrency result. No live model benchmark, cost measurement,
ten-user load result or deployed cold start is recorded here. These are explicit
gaps; the configured 10-second test timeout/45-second generation timeout cannot
be reported as measured response times.

| Required measurement | Definition | Current result |
| --- | --- | --- |
| Standard response <10s | End-to-end generation from request acceptance to validated/published response; define fixture/model first | Not measured |
| 10 concurrent users | Distinct authenticated users with owned materials and configured credentials; report successes, conflicts, 429/5xx and latency | Not measured |
| p50/p95/p99 latency | Separate catalog, extraction, quiz, notes and grading; cold/warm runs | Not measured |
| Output quality | Human-reviewed grounding, topic coverage, distractor plausibility, language fidelity, schema pass rate | No scored corpus |
| Provider usage/cost | Actual returned token usage and account billing, with model/date/pricing recorded | No collector/result |
| Cyrillic | UTF-8 round trip plus source-language/factual review | Test scenario documented; no live scored result |
| RAG precision/recall | Requires indexing/retrieval implementation and labeled relevance set | Not applicable to current non-RAG pipeline |

### Reproducible benchmark protocol

1. Select the synthetic fixtures in [scenarios](SCENARIOS.md), record their hashes,
   text lengths, languages and OCR/non-OCR variant. Define a "standard request"
   (for example a short fixture and three questions) before collecting data.
2. Record Git SHA, selected model ID, effective limits, platform resources,
   database/storage region and exact environment/image versions. Alias IDs can
   change behavior upstream; do not claim pinned model reproducibility.
3. Use at least 30 sequential measured requests for an exploratory latency report,
   separate warm-up from measurements, then test 10 simultaneous distinct users.
   Report sample count and uncertainty; this sample plan is not a proof by itself.
4. Run mocked-provider load separately to isolate application throughput; clearly
   label it simulated. Live provider load needs tester authorization/budget and
   may encounter account limits. Never generate paid traffic just to fill a table.
5. Collect status, duration, task, job outcome and resource usage without bodies,
   keys or tokens. Inspect persisted artifacts after timeout to detect ambiguous
   success. Same-user/material conflicts are expected controls, not throughput.
6. Publish raw sanitized samples, percentiles/error rate, quality scores, hardware
   and costs. Compare models on the same fixtures/options; do not invent results.

Heroku's initial response window can be shorter than provider timeout. Extraction
is background work, but the Tika HTTP hop and generation endpoints remain subject
to router limits. Load testing must include those limits. See
[container measurements](../Deployment/MEASUREMENTS.md).

## Future extension boundaries

RAG needs chunking, embeddings, index access scoped by owner, semantic retrieval,
source attribution and a labeled quality set; uploading a file alone is not RAG.
Chat needs a message/session contract, history privacy/retention, context budgeting
and UI states; saved quiz drafts are not a substitute. Tool use needs at least
three explicitly authorized tools with validation and bounded execution. Async
generation needs a job submission/status/result contract and durable worker
execution, not just a RUNNING row. Each is new implementation work, not a feature
that becomes available through documentation or a model switch.
