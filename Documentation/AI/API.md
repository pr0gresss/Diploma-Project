# AI workflow API

Canonical contract: [generated OpenAPI](../Backend/API/reference/openapi.json),
[endpoint list](../Backend/API/reference/endpoints.md), and
[authentication/errors](../Backend/API/reference/authentication-and-errors.md).
The specification currently describes 49 operations across the whole application.
This guide covers the AI workflow; it does not replace generated schemas.

Use direct backend paths below (local origin http://localhost:3000). Through the
website proxy, prepend `/api` (local origin http://localhost:8080). All listed
operations require `Authorization: Bearer <application-JWT>`. This JWT is separate
from an OpenAI key. Use real resource UUIDs and JSON Content-Type where applicable.

## Settings and catalog

| Method / path | Input | Success |
| --- | --- | --- |
| GET /me/ai-settings | None | 200 masked settings |
| PUT /me/ai-settings | `{apiKey?,model}`; first save needs key | 200 masked settings |
| DELETE /me/ai-settings | None | 204, no body; does not revoke the provider key |
| GET /me/ai-settings/models | None; uses saved key | 200 `{models:string[]}` |
| POST /me/ai-settings/models | `{apiKey?}`; supplied key is transient, otherwise use saved key | 200 same catalog; no persistence |
| POST /me/ai-settings/test | No domain input | 200 `{success:true}`; billable saved-key/model request |

Illustrative save body (replace the placeholder privately; choose a model actually
returned for that account; the example ID is not a recommendation/access promise):

```json
{ "apiKey": "YOUR_PRIVATE_OPENAI_API_KEY", "model": "gpt-4.1-mini" }
```

Masked response:

```json
{
  "configured": true,
  "keyLast4": "1234",
  "model": "gpt-4.1-mini",
  "updatedAt": "2026-12-04T10:00:00.000Z"
}
```

Before setup, configured is false and the other fields are null. No raw key,
ciphertext, keyring or `allowedModels` field is returned. GET settings/models use
Cache-Control:no-store. Model-only saves omit apiKey. Saving is encryption and
persistence, not proof of provider access, credit or generation compatibility.

## Document and generation endpoints

| Method / path | Input and behavior | Success |
| --- | --- | --- |
| GET /materials/{materialId}/download | Owner downloads the original independently of extraction | 200 attachment |
| GET /materials/{materialId}/preview | Owner previews a document or UTF-8 content | 200 PDF or text |
| POST /workspaces/{workspaceId}/materials | Multipart: one `file` (PDF, DOCX, DOC, PPTX, PPT, TXT, MD and CSV, 1 byte-10 MiB), optional displayName; stores original and queues extraction | 201 Material summary |
| GET /materials/{materialId} | Owned material and processing metadata | 200 Material details |
| GET /materials/{materialId}/jobs | Owned material processing/generation jobs | 200 job array |
| POST /materials/{materialId}/extraction/retry | Retry uploaded/failed material extraction subject to service rules | 201 processing job |
| POST /materials/{materialId}/quizzes/generate | Options below; owned READY source read server-side | 201 Quiz summary |
| GET /quizzes/{quizId} | Quiz-taking content/options; correct-answer flags are not exposed here | 200 quiz-taking shape |
| POST /materials/{materialId}/study-guides/generate | `{}` or optional displayName; source-based generation; current workspace UI calls this too | 201 StudyGuide summary |
| GET /study-guides/{guideId} | Owned persisted note | 200 summary plus Markdown content |

Quiz request:

```json
{
  "displayName": "Transactions practice",
  "questionCount": 6,
  "questionTypes": ["SINGLE_CHOICE", "SELECT", "MULTI_SELECT"]
}
```

displayName is optional (1-255 trimmed characters); count defaults to 10 and
must be 1-50. Types default to all three; 1-3 distinct supported types. Unknown
fields, caller-supplied source/prompt/URL, invalid types and duplicate types are
rejected. Full input including system/schema/task overhead must fit configured
limits. A synchronous generation response is not a 202 queue acknowledgement.

Illustrative Quiz summary (questions are retrieved separately):

```json
{
  "id": "11111111-1111-4111-8111-111111111111",
  "materialId": "33333333-3333-4333-8333-333333333333",
  "displayName": "Transactions practice",
  "createdAt": "2026-12-04T10:00:00.000Z",
  "updatedAt": "2026-12-04T10:00:00.000Z",
  "questionCount": 6,
  "attemptCount": 0,
  "latestAttemptId": null,
  "latestScorePercent": null,
  "activeDraft": null
}
```

Note request `{ "displayName":"Revision notes" }` or `{}`. The response is:

```json
{
  "id": "22222222-2222-4222-8222-222222222222",
  "materialId": "33333333-3333-4333-8333-333333333333",
  "displayName": "Revision notes",
  "createdAt": "2026-12-04T10:00:00.000Z",
  "updatedAt": "2026-12-04T10:00:00.000Z"
}
```

GET /study-guides/{guideId} additionally returns `content`, a Markdown string.
These are synthetic contract examples, not evidence of live generation.
For durable quiz answers/submission use the draft/attempt operations in the
canonical specification; grading is server-side business logic, not an LLM call.

## Errors and abuse controls

| Status | Meaning / client action |
| --- | --- |
| 400 | Invalid shape/count/type, blank source or input budget exceeded; correct input |
| 401 | Application authentication missing/expired; sign in |
| 404 | Resource absent or not owned; do not reveal another user's data |
| 409 | Material not READY, generation already active, or revision/state conflict; inspect status |
| 413 / 415 | Upload too large / unsupported type; choose an accepted file |
| 429 | Application endpoint throttle; wait before retrying |
| 503 ai_unavailable | Provider/key/model/quota/timeout/output failure; inspect sanitized reason |
| 503 storage_error | Private object storage unavailable; retry after service recovery |

AI error example:

```json
{
  "statusCode": 503,
  "message": "Service temporarily unavailable",
  "errorCode": "ai_unavailable",
  "details": { "reason": "quota_exhausted" }
}
```

Reasons include key_missing, key_invalid, model_access, quota_exhausted,
rate_limited, unavailable and server_configuration. Provider auth failure is not
an application 401. Invalid JSON and refusal may surface as unavailable. Provider
messages/credentials are never intentionally returned. Application throttle errors
come from Nest's throttler and need not have this domain-error envelope.

Settings saves/catalog calls have per-user throttles (10/minute per decorated
handler); connection tests are 3/minute. Generation uses per-user in-process
concurrency plus database per-material/type gates, not a distributed spending
quota or general generation requests/minute limit.

Do not automatically retry generation POST after a timeout: upstream work or
publication may already have completed. Read jobs and saved resources first.
