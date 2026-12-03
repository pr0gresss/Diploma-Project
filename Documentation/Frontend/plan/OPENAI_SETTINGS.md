# Frontend Settings: per-user OpenAI API keys

Status: historical implementation plan. The modal/API-key flow is implemented; see [current frontend behavior](../AI_SETTINGS.md).

## Goal

Add an authenticated Settings modal where each user saves, replaces, tests and
removes their own OpenAI API key and chooses a supported model. Settings opens in
place from the sidebar and the header account menu; there is no `/settings` route.
Backend generation uses that user's credential directly, replacing shared Codex
gateway credentials.

Call the credential an **OpenAI API key**, not an OAuth token. Explain that API
requests use the user's OpenAI API billing. Do not promise ChatGPT subscription
coverage. Keep the existing application login separate from AI configuration.

## Backend prerequisites and API contract

Implement the backend before enabling the real frontend flow. These endpoints are
proposed, not existing capabilities. Derive ownership from the authenticated user;
never accept a userId from the frontend for credential access.

| Endpoint                        | Request                                        | Response                 |
| ------------------------------- | ---------------------------------------------- | ------------------------ |
| GET /me/ai-settings             | None                                           | Safe status              |
| GET /me/ai-settings/models      | None; uses saved key                           | Text model ids           |
| POST /me/ai-settings/models     | Optional transient apiKey                      | Text model ids           |
| PUT /me/ai-settings             | apiKey (optional for existing settings), model | Updated safe status      |
| DELETE /me/ai-settings          | None                                           | 204; idempotent          |
| POST /me/ai-settings/test       | None; uses saved settings                      | Safe test result         |

Safe status shape:

```ts
interface AiSettingsStatus {
  configured: boolean;
  keyLast4: string | null;
  model: string | null;
  updatedAt: string | null;
}

interface AiModels {
  models: string[];
}

interface SaveAiSettingsInput {
  apiKey?: string;
  model: string;
}
```

The backend reads OpenAI's `GET /v1/models` and filters it server-side to chat/text
ids for quiz generation, excluding image, video, audio, embedding, moderation,
realtime, search, codex, reasoning-only and dated snapshot models. The frontend never calls OpenAI
directly and must not hardcode a model catalog or accept arbitrary provider URLs.
A transient key may be posted to the models endpoint before the first save; it is
used for that request only and is never persisted. The saved model remains
selectable even when absent from a fresh catalog or when catalog loading fails.

On first save, apiKey is required. For model-only changes, omit apiKey entirely;
never send an empty string or masked suffix as a replacement. DELETE removes the
credential. Responses and errors must never include raw keys or encrypted values.

Define stable error codes for missing key, invalid/revoked key, model/permission
rejection, quota exhaustion, rate limiting, timeout and provider unavailability.
Follow existing application HTTP error conventions. Do not forward OpenAI's 401
as application session expiry, because that could trigger logout.

Backend requirements:

- Encrypt credentials at rest with authenticated encryption and a versioned key
  from the hosting secret manager. Do not hash API keys: the backend needs the
  original value when calling OpenAI.
- Store one credential record per application user and enforce ownership for
  every operation and generation request. No fallback to a shared operator key.
- Keep credentials out of database job payloads, logs, telemetry and API responses.
- Use the fixed official OpenAI API origin. Preserve output validation, timeouts,
  generation limits, material ownership and job failure cleanup.
- Test connection makes a small, bounded inference request, which may be billed.
  Saving alone validates structure and does not prove access or available quota.
- Removal prevents future credential use; it does not revoke the key at OpenAI
  or cancel a provider request already in flight.

Full-stack reference:
[Per-user keys plan](../../../docs/superpowers/plans/2026-12-02-per-user-openai-keys.md).

## Frontend files

Paths are relative to Frontend/src/app/.

| File                                                   | Responsibility                                          |
| ------------------------------------------------------ | ------------------------------------------------------- |
| features/settings/settings-dialog.component.ts         | Standalone modal, form state and actions                |
| features/settings/settings-dialog.component.html       | Accessible form, status and feedback                    |
| features/settings/settings-dialog.component.scss       | Responsive styles using existing tokens                 |
| features/settings/settings-dialog.component.spec.ts    | User flows and secret-handling tests                    |
| features/settings/ai-settings.store.ts                 | Session-only masked key suffix and model state          |
| shared/services/api.models.ts                          | Safe status, save-input and test-result types           |
| shared/services/repositories/ai-settings.repository.ts | HttpClient requests                                     |
| shared/services/ai-settings.service.ts                 | Follow existing service/repository conventions          |
| shared/components/side-panel.component.ts and .html    | Settings button emitting a modal-open event             |
| shared/components/header.component.ts and .html        | Settings item in the account menu                       |
| shared/layout/platform-state.service.ts                | `settingsOpen` signal and open/close actions            |
| shared/layout/platform-template.component.ts and .html | Render the modal inside the authenticated shell         |
| Existing quiz-generation error UI                      | Open the Settings modal for missing/invalid credentials |

Use the existing settings icon, standalone Angular components and SCSS conventions.
Do not add another UI framework. Settings is a modal rendered by the authenticated
platform shell, not a route and not a `PlatformSection` or `SidePanelNav` value, so
it never becomes the active navigation item. Close the mobile menu when the modal
opens and keep the current route and workspace selection unchanged.

Use API_BASE_URL from shared/services/api.config.ts and the existing authentication
interceptor. Its default is /api, so repository URLs are
`${this.baseUrl}/me/ai-settings`. Do not duplicate the prefix or call OpenAI from
Angular. Follow UsersRepository and UsersService for dependency injection and
Observable-based HTTP access.

## Modal layout and behavior

1. Open Settings from the authenticated sidebar and the header account menu without
   navigating. Give the modal `role="dialog"`, `aria-modal`, a labelled title and
   Escape/backdrop dismissal.
2. Fetch safe status and allowed models. Display loading/retry states.
3. Show an OpenAI API section with password-type key input, model selector and
   Save action. Add an API billing explanation and a link to OpenAI key management.
4. For configured users, show only a masked suffix and last-updated date. Never
   prefill the input with a saved key. Allow model-only changes without re-entry.
5. Save/Replace sends the new key only when entered. Clear raw input after a
   successful save and when the modal closes. Display 'Settings saved'.
6. Test connection uses saved settings. Explain possible API charges before the
   action, disable testing while edits are unsaved, and display a separate
   'Connection test passed' result. Do not imply it proves future quota/access.
   Load models automatically for the saved key when Settings opens. For a typed,
   unsaved key, fetch automatically when the key field loses focus. Do not show
   Load models or Refresh models buttons.
7. Remove uses the existing confirmation-dialog conventions. After success, reset
   to unconfigured state. Explain that OpenAI-side revocation is separate.
8. Missing-key generation errors open the Settings modal. Keep existing generation
   and material READY/ownership behavior.

Serialize Save, Test and Remove so requests cannot race. Disable duplicate
submissions and show progress for the active action. Render safe, actionable
messages for invalid keys, unavailable models, quota problems and transient errors.
Do not render raw provider errors. Preserve application login on provider failures.

Require a bounded, nonblank key on first save, matching backend validation. Avoid
assuming one fixed key prefix or length. Reject whitespace-only input; agree any
trimming behavior with the backend. Model must come from the loaded text-model
catalog, and a saved model must remain usable when the catalog is unavailable.

Use visible field labels, associated validation messages, keyboard-accessible
controls, live status feedback and focus management in dialogs. Reuse theme,
spacing and button styles. Verify small screens without horizontal overflow.

## Secret handling

- Keep the raw input only in transient component form state and the HTTPS save
  request. Do not store it in localStorage, sessionStorage, IndexedDB, persisted
  signals, route parameters or query strings.
- Do not cache raw keys in root-provided services, request replay buffers or
  retry queues. Disable automatic retries for saves and billable tests.
- Never log credential request bodies or send them to analytics/error monitoring.
- Mask the saved value using keyLast4 only. Do not add a reveal/download endpoint.
- Clear input and user-specific settings on logout/user changes. Cancel stale
  requests and prevent an old user's response from populating a new session.
- Error UI and test fixtures use synthetic credentials only. Never put real keys
  into screenshots, generated docs, committed examples or CI artifacts.

## Implementation order

- [ ] Implement and document backend contract, ownership and encrypted storage.
- [ ] Add frontend types, repository and service with HTTP contract tests.
- [ ] Add sidebar/header entry points and platform-layout modal state handling.
- [ ] Build loading/unconfigured/configured states and masked display.
- [ ] Add first save, replacement and model-only updates.
- [ ] Add explicit saved-key testing and confirmed removal.
- [ ] Connect generation errors to Settings.
- [ ] Verify accessibility, responsive layout and secret handling.
- [ ] Remove gateway service/scripts/shared credential configuration in the
      backend/deployment work once per-user generation is verified. Do not delete
      operator private files or Docker volumes automatically.

## Tests and acceptance

Use Vitest/jsdom and Angular HTTP testing utilities, with mocked backend/provider
responses. Add tests for:

- Settings is unavailable outside the authenticated shell; modal loading states.
- Empty/configured/error states and safe masked rendering.
- First save sending the typed key once and clearing input after success.
- Model-only update omitting apiKey; masked text never submitted as a key.
- Replacement not exposing either old or new raw keys in rendered status.
- Save failures not claiming the key was validated.
- Test using saved settings; unsaved edits cannot be mistaken for tested values.
- Invalid-key, quota, permission, timeout and unavailable-provider feedback.
- Removal cancellation and successful reset.
- Duplicate submissions and overlapping actions.
- Closing the modal/logout clearing raw input and preventing stale cross-user state.
- Provider authentication errors not logging the application user out.
- No credential writes to browser storage or console output.
- No active Settings navigation item; mobile menu closes when the modal opens.
- Missing-key generation errors opening the Settings modal.

Run from Frontend/:

```sh
npm run lint
npm run format:check
npm run typecheck
npm run test:ci
npm run build
```

A live connection check is a manually initiated test with a dedicated test key.
CI uses no real provider credentials. Backend integration tests must independently
verify two-user credential isolation, encrypted persistence and secret-free error
responses; frontend tests cannot establish those guarantees.

## References

- [OpenAI key safety](https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety)
- [Frontend architecture](../architecture.md)
- [API conventions](../api-services.md)
- [Frontend testing](../testing.md)
