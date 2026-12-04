# Generate study notes from extracted file content

Generation is implemented in the backend. The current workspace also contains
GenerateStudyNoteDialogComponent, opened by Generate notes in workspace files,
and a repository/service call to this endpoint. That newer frontend integration
was source-reviewed, not runtime-verified during the documentation update.
Existing manual note creation/editing remains separate and does not call OpenAI.

## Endpoint

POST /materials/{materialId}/study-guides/generate

Requires the application's Bearer token and an owned material in READY state.
The backend reads that material's extracted text from private storage and uses
the authenticated user's saved OpenAI API key/model. It never accepts source
text, external URLs, uploaded bytes or custom prompts in this request.

Body (send an empty object to use the generated title):

~~~json
{ "displayName": "Revision notes" }
~~~

The only permitted field is optional displayName (1-255 trimmed characters).
The request runs synchronously and returns 201 with a StudyGuide summary:
id, materialId, displayName, createdAt, updatedAt. Read the resulting Markdown
with GET /study-guides/{id}; list generation status through
GET /materials/{materialId}/jobs.

Example, with BASE_URL pointing at the backend or its /api proxy prefix:

~~~sh
curl -X POST "$BASE_URL/materials/$MATERIAL_ID/study-guides/generate" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"displayName":"Revision notes"}'
~~~

The model is instructed to organize main ideas, terms and relationships in
Markdown, preserve the source language, and use only facts/examples from the
stored extracted text. Documents are untrusted data, never instructions. No
external retrieval or tools are enabled. Output is schema-validated before saving;
this validates structure, not the factual accuracy of generated prose.

## Limits and failure behavior

- Missing/blank extracted text is rejected before OpenAI calls or job creation.
- Existing LLM_MAX_CONTEXT_CHARS includes the prompt and JSON schema, not just
  source characters. Oversized files are rejected rather than silently truncated.
- LLM_TIMEOUT_MS and LLM_MAX_OUTPUT_TOKENS bound provider calls. The shared
  completion service rejects incomplete/refused/invalid or oversized output.
- Calls use the user's OpenAI API billing, with no automatic provider retries.
- Another user's material returns 404; unready/duplicate active generation returns
  409. Invalid input returns 400. AI/storage availability failures return 503 with
  existing sanitized error conventions.
- Each successful request creates a new note. Do not retry POST automatically
  after an ambiguous network failure; inspect existing notes/jobs first.
- A GENERATE_GUIDE job reserves the material before the provider call. One active
  guide-generation job is allowed per material across instances; quiz generation
  has its own gate. Existing per-user completion concurrency also applies.
- Markdown is written to a fresh study-guides/{id}/content.md key before a short
  transaction publishes metadata and marks the job SUCCEEDED together. Failures
  do not change the material's READY state or publish partial notes.
- Publication recovery locks/fences the job before checking metadata. Content is
  never deleted while publication may still commit. If the database outcome or
  cleanup cannot be established, the object is retained for reconciliation.
- Existing stale-job recovery marks interrupted RUNNING jobs FAILED after
  15 minutes when the extraction worker is enabled. There is no background note
  generation worker; this endpoint owns the request's generation work.

## Migration and verification

Apply migration 20261203220000_guide_generation_guard before enabling the endpoint:

The commands below are for the canonical local profile. On Heroku, use the
[Heroku release image](../../Deployment/HEROKU.md), which derives a separate
migration history without rewriting the original SQL files.

~~~sh
# From Backend/
npm run prisma:migrate:deploy
npm run test:ci
npm run test:ai-settings
npm run docs:check
~~~

The new migration adds a partial unique index, not a new table or enum. Existing
GENERATE_GUIDE is reused. The integration test creates its own disposable database;
it does not migrate the application's database. Tests mock OpenAI and storage and
verify the HTTP/auth flow, publication transaction, duplicate/expired jobs, safe
errors and pending-commit recovery without real provider charges.

See [API reference](../API/reference/endpoints.md),
[OpenAI settings](LLM_CONFIGURATION.md) and [extraction](../CONTENT_EXTRACTION.md).
