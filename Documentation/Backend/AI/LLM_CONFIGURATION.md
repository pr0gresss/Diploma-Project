# Per-user OpenAI configuration

Generation calls the official OpenAI API directly using the signed-in user's saved
API key. There is no shared key, login proxy or automatic fallback.

## Server setup

Apply database migrations with npm run prisma:migrate:deploy from Backend/.
Configure these secrets on every backend instance:

- AI_KEYRING: JSON object mapping version IDs to base64-encoded random 32-byte keys.
- AI_ACTIVE_KEY_ID: the version ID used for newly saved API keys, for example v1.

Generate an encryption key in your private shell with:

    node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"

Put its output in your hosting secret manager, not source control. Example shape
(do not use the placeholder as a real key):

    AI_KEYRING='{"v1":"YOUR_BASE64_ENCRYPTION_KEY"}'
    AI_ACTIVE_KEY_ID=v1

For local execution use Backend/.env; for Compose use CI/.env with --env-file.
Blank encryption configuration allows non-AI features to start; attempts to save
or use credentials fail closed. Malformed supplied configuration prevents startup.
Keep the same keyring across replicas and restarts. Never derive it from a JWT key
or generate a fresh value automatically at startup.

## Website flow

Open AI settings from the sidebar or account menu. Enter your own OpenAI API key,
leave the key field to load its models automatically, choose one and save. There
is no Load models button. Save stores the credential
encrypted; it does not prove API permissions or available quota. Test connection
sends a small billable inference request. OpenAI API billing is separate from
application login.

The GET/PUT /me/ai-settings endpoints return only configured, keyLast4, model and
updatedAt. DELETE removes the stored credential but does not revoke it at OpenAI.
POST /me/ai-settings/test uses the saved key/model. GET /me/ai-settings/models
lists models for the saved key; POST /me/ai-settings/models accepts an optional
transient apiKey so a first-time user can load models before saving. A transient
key is used for that request only and is never stored. All endpoints require the
application's bearer authentication.

The model catalog comes from OpenAI's GET /v1/models response, filtered server-side
to an ID policy intended for GPT chat/text aliases used with JSON-mode Chat Completions: image, video,
audio, embedding, moderation, realtime, search, codex, reasoning-only and dated
snapshot ids are excluded. This policy is not proof of modality, JSON-mode support or account access; inference can still fail. A saved model missing from the current catalog is not injected into the dropdown; select a currently listed text model before saving. Requests use Chat Completions JSON mode with
local schema validation, store:false, max_completion_tokens, disabled automatic
retries and a fixed official API origin. Errors expose safe reason codes,
not provider response bodies or credentials. Existing per-material database job
constraints remain; per-user in-process concurrency is not a distributed spending
limit. An already-running upstream request can finish after key removal.

Server-controlled limits remain LLM_TIMEOUT_MS, LLM_MAX_CONTEXT_CHARS and
LLM_MAX_OUTPUT_TOKENS. Individual API keys/models are configured only in Settings.

## Rotation and backups

Add a new random key under a new version while retaining old keys. Change the
active version to encrypt new/replaced credentials with it. Existing records keep
their saved version and still decrypt with the old key. Re-save credentials or
perform a reviewed decrypt/re-encrypt migration before retiring an old version.
Keep old encryption keys available for retained backups. Losing the keyring makes
saved credentials unrecoverable; users must replace their saved API keys.
Database reporting roles cannot read the credential table. Database backups still
contain encrypted secrets and require normal access control.

## Deployment and migration

The normal migration commands above target the canonical local profile. For
Heroku, use the [separate release image and migration profile](../../Deployment/HEROKU.md);
do not apply local role-management SQL to the Heroku database.

No existing operator credentials are assigned to users automatically. Every user
must save their own key. Old private helper files and Docker volumes are left
untouched; they are no longer mounted or used. Do not copy private credential files
into images. CI tests use synthetic keys and mocked OpenAI responses.

See https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety.

## Live text-model catalog

GET /me/ai-settings/models lists models using the saved API key. POST to the same
path with { apiKey } lists models for an unsaved/replacement key without persisting
it. Both return { models: string[] }. GET /me/ai-settings returns only configured,
keyLast4, model and updatedAt; it no longer includes allowedModels.

The modal automatically fetches the saved-key catalog when opened and fetches with
a newly entered key when the key field loses focus. There is no Load models button.
The backend filters Models.list through model-catalog.ts, allowing current GPT chat
aliases compatible with text quiz generation. Specialized image/audio/realtime,
embedding/moderation/video, coding-only, Responses-only and dated snapshot variants
are omitted. The catalog is not proof of available credit or generation permission.
See [frontend behavior](../../Frontend/AI_SETTINGS.md).

## Study notes

The backend can also generate Markdown study notes from owned READY materials using the same per-user key/model and generation limits. See [endpoint and lifecycle](STUDY_NOTE_GENERATION.md).
