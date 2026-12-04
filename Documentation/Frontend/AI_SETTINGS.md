# AI settings and text models

Settings opens as a modal from the sidebar or header account menu; there is no
/settings route. Authentication and the OpenAI API connection are separate.

## Opening and changing settings

1. GET /me/ai-settings loads the signed-in user's configured flag, masked key
   suffix, saved model and update timestamp. Credentials are never returned.
2. If a key is saved, GET /me/ai-settings/models loads its current text-model
   catalog. The dropdown selects the saved model only if it is in that catalog.
3. For first-time setup or key replacement, enter a key and leave the key field.
   POST /me/ai-settings/models uses this transient key to load models automatically,
   without saving it. There is no Load models or Refresh models button.
4. Choose a text model and Save. PUT /me/ai-settings stores the key encrypted and
   saves the chosen model. A model-only update omits apiKey, preserving the key.
5. Test connection uses the saved settings and makes a small billable inference
   request. Unsaved changes must be saved first. Catalog loading itself does not
   make an inference request; a catalog result does not guarantee credit or access
   to every generation feature.
6. Remove deletes this application's stored credential, not the OpenAI-side key.
   Cancel discards unsaved edits; it does not save. Raw input is cleared on close.

An empty/failed catalog is shown explicitly. A missing saved model is not silently
added to the dropdown. Choose a currently listed model before saving. Changing a
key clears the previous catalog, and stale responses cannot replace a newer catalog.

## Endpoints

All paths below are backend paths; the frontend prefixes them with API_BASE_URL
(default /api). The normal bearer interceptor supplies application authentication.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | /me/ai-settings | Current masked settings |
| GET | /me/ai-settings/models | Catalog using the saved key |
| POST | /me/ai-settings/models | Catalog using an unsaved key in { apiKey } |
| PUT | /me/ai-settings | Save { apiKey?, model } |
| DELETE | /me/ai-settings | Remove saved credential |
| POST | /me/ai-settings/test | Test saved credentials/model |

Status shape: configured, keyLast4, model, updatedAt. Catalog shape: { models: string[] }.
There is no allowedModels property on the settings response and no separate generic
/models endpoint. Settings/model endpoints do not reveal provider credentials.

The backend calls OpenAI Models.list, filters its IDs using model-catalog.ts and
orders the result by creation date. Models.list does not expose modality/endpoint
capabilities, so the application applies a conservative policy for current GPT
chat aliases compatible with the JSON quiz generator. Image, audio, realtime,
embedding, moderation, video, coding-specialist, Responses-only and dated snapshot
variants are excluded. Multimodal models capable of ordinary text chat may remain;
the application sends text only. Update the policy and tests when supporting a new
model family. OpenAI still determines actual account/model access at inference time.

## State and safety

AiSettingsRepository owns HTTP calls; the shell-scoped AiSettingsStore holds only
masked metadata and catalog IDs. SettingsDialogComponent holds transient key input
and handles loading, form state, feedback and automatic catalog requests. Neither
keys nor catalogs are persisted to browser storage. Save and catalog requests use
HTTPS in deployment; Angular never calls OpenAI directly.

Provider failures use ai_unavailable with a sanitized details.reason such as
key_missing, key_invalid, model_access, quota_exhausted, rate_limited or unavailable.
Provider authentication failure is not an application 401 and must not log users
out. Missing-key generation errors offer an Open AI settings action.

## Setup and verification

Apply the user_openai_settings migration through the deployment's migration profile and provision AI_KEYRING and
AI_ACTIVE_KEY_ID before saving credentials. These are server encryption secrets,
not users' API keys. LLM_TIMEOUT_MS, LLM_MAX_CONTEXT_CHARS and LLM_MAX_OUTPUT_TOKENS
remain server-controlled. See [backend setup](../Backend/AI/LLM_CONFIGURATION.md).

Run npm run lint, npm run format:check, npm run typecheck, npm run test:ci and
npm run build from Frontend/. Tests cover opening/loading, automatic key-field
catalog requests, model labels, masked state, saves, cancellation, provider failures
and stale-response protection with mocked HTTP/provider responses.
