# Security, logging and system limitations

## Keys, identity and privacy

Application JWTs authenticate the user. Resource access is scoped to that user;
foreign materials/notes/quizzes are not available by guessing IDs. AI API keys are
never substitutes for application authentication.

Users submit their own OpenAI key over the application connection. The backend
stores it encrypted with AES-256-GCM, a fresh 12-byte nonce and an authentication
tag. Additional authenticated data binds user ID, provider and key version. A
one-way hash would not work because the provider requires the original key on
each call. Responses expose only a masked suffix and selected model metadata.

The operator supplies AI_KEYRING/AI_ACTIVE_KEY_ID via private environment/hosting
configuration. Users' keys are not shared ENV credentials: this is an intentional
adaptation of the rubric's ENV-key rule to a per-user bring-your-own-key design.
Browser settings state keeps raw input transient; do not persist it to browser
storage or analytics. Deleting the app credential does not revoke the provider key
or cancel an already-running provider call. Rotation/backups must preserve older
encryption versions until dependent records/backups are migrated or retired.

The local reporting role is denied access to user_openai_settings. Database owners
and operators with the encryption keyring still have privileged access. The
Heroku profile uses a managed owner instead of local group roles. Encrypting the
database field does not replace access controls, protected backups or key custody.

Source text is sent to OpenAI for generation. `store:false` is requested; that is
not a blanket guarantee of zero upstream retention or compliance. Assess provider
policies/data permissions separately. Original documents and Markdown are private
objects; do not log bodies, signed links or storage credentials for diagnostics.

## Prompt injection and content controls

Current controls are source ownership, strict options-only generation APIs,
fixed task templates, system/user role separation, untrusted-source delimiters,
bounded input/output and local structural/domain validation. Users cannot choose
arbitrary provider URLs or attach executable tools. Keys are not included in
prompts. The note prompt explicitly prohibits unsupported facts and external
citations/examples.

There is **no** dangerous-pattern sanitizer, intent classifier, toxicity check,
moderation endpoint, delimiter escaping or independent factual verifier. Prompt
instructions are a mitigation, not proof against malicious source text. A
structurally valid answer can still repeat malicious instructions or invent facts.
Do not label the implementation fully compliant with the rubric's filtering or
fact-checking requirements. Evaluate adversarial fixtures and consider a dedicated
content policy/validation stage before claiming that protection.

## Abuse, limits and failure handling

- Auth registration/sign-in and settings endpoints use Nest throttling; settings
  use verified user ID rather than shared proxy IP. Save/catalog handlers are
  10/minute and saved-key tests 3/minute. Storage is in-process; no shared limiter.
- Generation has one active completion per user/instance and database gates per
  material/type. Neither is a distributed quota, billing cap or a full
  requests-per-minute limit. Proxy/client-IP behavior for auth needs production review.
- Provider calls have bounded time/input/output and no automatic retries. Safe
  reasons distinguish missing key, invalid key, model access, quota, rate limits,
  server encryption setup and general unavailability. Provider auth errors do not
  become application 401 responses.
- Requests use awaited asynchronous network I/O, so one completion does not
  synchronously block the entire server. They still occupy an open HTTP request
  and memory, can outlive browser navigation, and can exceed Heroku's router window.
- Malformed/refused/incomplete output is not published. Job/error metadata is
  persisted without storing provider error bodies or API keys. For ambiguous
  publication, do not delete objects until a fenced lookup proves them unused.

## Logging and observability: current versus required

Current code emits domain events (for example processing_job_queued/claimed/
succeeded/failed, material_uploaded and quiz_attempt_submitted), identifiers and
timestamps through Nest logging to stdout/stderr. The bootstrap uses
`ConsoleLogger({json:false})`; despite structured parameters and older comments,
the actual output is **not JSON-lines logging**. Provider SDK logging is off.
The error filter records sanitized AI reason codes rather than raw provider bodies.

There is no complete LLM request/response audit event stream, tracing correlation
ID, latency/token/cost collector, usage dashboard, topic analytics, satisfaction
feedback or alert configuration. The rubric's request/response logging requirement
is only partially met by job metadata/domain events. Do not satisfy it by dumping
private prompts/responses or Authorization headers into logs.

Recommended future event shape (proposal, not implemented):

```json
{
  "event": "ai_generation_completed",
  "requestId": "opaque-correlation-id",
  "jobId": "opaque-job-id",
  "task": "quiz",
  "model": "selected-model-id",
  "durationMs": 0,
  "inputChars": 0,
  "outputBytes": 0,
  "outcome": "succeeded"
}
```

Record measured token usage/cost only when collected; do not infer billing from
character counts. Apply retention/access control and pseudonymize identifiers
before external telemetry. The example's zeros are schema placeholders, not metrics.

## What the assistant cannot currently do

| Limitation | Consequence |
| --- | --- |
| No general text-chat endpoint/interface | Users operate forms/documents; no arbitrary conversational follow-up |
| No session or cross-session chat history | Saved quizzes/notes/drafts are persistent study state, not dialogue memory |
| No RAG/vector database/index/search | Entire extracted source is sent when it fits; no 100-document KB or retrieval metrics |
| No tool/function/MCP orchestration | The LLM cannot choose a calculator, browser or external API |
| One saved user model; no routing/fallback | No automatic task-specific quality/cost model choice or failover |
| No moderation or typo/intent pipeline | No guarantee that inappropriate requests are classified or blocked |
| No independently verified grounding/citations | Review generated facts against source; notes are not a reference-checking service |
| No automatic long-context compression | Long documents are rejected; text extraction can also lose structure |
| PDF, DOCX, DOC, PPTX, PPT, TXT, MD and CSV | UTF-8 for text uploads. No standalone image/audio processing or live voice |
| No streaming, inference cache or batch API | Results arrive after the whole request; repeated generation may be billable again |
| No tenant-wide distributed budget/limiter | Multi-instance concurrency/cost protection is incomplete |
| No validated ten-user / <10s guarantee | Must benchmark on chosen model, document size and deployment |
| New frontend generated-note action is not runtime-verified here | Workspace dialog calls the backend; manual note editing remains separate |
| Editor's AI suggestion is static | AI_SUGGESTION in StudyNotesPageComponent is a hardcoded placeholder, not a provider response; relabel/remove or implement it before presenting it as AI |
| No verified production URL/rollout | User-provided domains/app URLs alone are not deployment evidence |

See [requirement coverage](REQUIREMENTS.md), [prompt tests](SCENARIOS.md),
[benchmarks](DEVELOPMENT_AND_BENCHMARKS.md), and
[deployment constraints](../Deployment/HEROKU.md).
