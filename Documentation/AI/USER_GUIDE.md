# Using the study assistant

## Start a study workflow

1. Start the [local containers](../Deployment/README.md), or open the deployed
   website after its deployment has been verified. Register or sign in.
2. Create/open a workspace. Upload files up to 10 MiB each. Supported formats include PDF, DOCX, DOC, PPTX, PPT, TXT, MD and CSV. Use UTF-8 for text files.
   Do not upload secrets or documents you are not permitted to send to a provider.
3. Wait for extraction. Material state progresses through UPLOADED/PROCESSING to
   READY, or FAILED if extraction cannot complete. Generation requires READY.
4. Open Settings from the sidebar or account menu. Current masked settings load
   from the backend. If configured, the saved-key catalog loads automatically.
5. To connect/replace a key, enter your OpenAI API key and leave the field; the
   text-model dropdown loads automatically. There is no Load models button.
6. Choose an available model and Save. Keep an existing key by leaving the
   replacement field empty. Save does not test billing/permissions. The optional
   Test connection sends a small billable model request after settings are saved.

The website shows only the saved key's last four characters. Remove deletes this
app's credential, not the OpenAI-side key. Cancel discards unsaved edits. Your
ChatGPT login/subscription and application login are separate from API billing.

## Generate, answer and resume a quiz

1. Open Generate quiz from the workspace/files or quizzes page.
2. Select READY materials, question types and a count from 1 to 50. Multiple
   selected materials are processed sequentially, creating one quiz per material.
3. Submit. Busy controls and generation feedback indicate processing. Completed
   quizzes remain saved if a later selected material fails; Retry remaining does
   not recreate the already completed items.
4. Open a quiz. Answer radio-button SINGLE_CHOICE, dropdown SELECT and checkbox
   MULTI_SELECT questions. The server persists draft revisions as you work.
5. Save progress or return later. A revision conflict requires reloading the
   server draft rather than overwriting another version silently.
6. Answer all questions and submit. The server calculates the score and exposes
   correct selections/explanations in the result. Try again creates/resumes a
   new active draft, not a model conversation.

Starting another generation uses another material/options request. There is no
New conversation control, free-form chat box, typing stream or conversational
history. Leaving a page can cancel the browser subscription; it does not guarantee
that already accepted backend/provider work stops or avoids billing.

## Generate study notes

In the current frontend source, select files in a workspace and choose Generate
notes. The dialog offers READY materials, shows a generating state and creates
one note per selected material sequentially. Completed notes remain saved on a
partial failure; Retry remaining processes unfinished materials. A single result
opens the selected note; multiple results return to the workspace notes list.
This newer frontend flow was source-reviewed, not UI-tested in this doc update.

Alternatively, with an application JWT and your owned READY material, use Swagger
or an HTTP client:

```http
POST /materials/{materialId}/study-guides/generate
Authorization: Bearer <application-JWT>
Content-Type: application/json

{"displayName":"Revision notes"}
```

Use `{}` for a model-generated title. Read Markdown through GET
/study-guides/{guideId} after the 201 summary response. The backend reads the
extracted content; do not send document text, URLs or custom prompts in this body.
Manual creation/editing of notes is distinct and does not call the model.
See [API examples](API.md) and [note lifecycle](../Backend/AI/STUDY_NOTE_GENERATION.md).

## Status and recovery

| What the user sees | What to do |
| --- | --- |
| Loading settings/models | Wait; a failed/empty catalog is explicit. Check key/network if it persists. |
| Saved model unavailable in catalog | Select a listed model; the app does not invent a dropdown entry. |
| Document FAILED | Check file validity, extraction availability and storage; retry extraction through supported flow/API. |
| Missing/invalid OpenAI key | Open Settings, replace/save and optionally test; application session remains signed in for provider errors. |
| Model access error | Select another actually available supported text model; check provider permissions. |
| Quota exhausted | Check your own OpenAI API billing; changing application password cannot fix it. |
| Rate limit / active generation | Wait and inspect existing work instead of repeatedly submitting. |
| Server encryption configuration error | Operator must configure the backend keyring; replacing the user's API key alone cannot fix it. |
| Long/blank source rejected | Upload a shorter valid document; no automatic chunking or summarization is implemented. |
| Timeout / ambiguous POST | Inspect jobs/quizzes/notes before retrying; completed work may exist. |

Review generated facts against the source. Structural validation is not fact
checking, and an explanation can still be wrong. PDF and Office extraction may lose
tables/layout, and scanned files depend on OCR. Source text is sent to OpenAI
when generating; save only documents appropriate for that data flow.

## Preview and download

Select a filename or choose **Preview** from its menu. Use the arrows to change pages or slides and select the zoom percentage to fit the width. Press Escape to return. Checkboxes still select sources for study notes and quizzes.

Choose **Download** in the menu or viewer to save the original file under its original filename, even if extraction failed or you changed its display name. Office previews are static and may differ in layout. If conversion fails, the viewer shows extracted text when available. Markdown over 200,000 characters opens as plain text. CSV previews use the first row as headings and show up to 10,000 data rows in pages of 50. CSV files with more than 256 columns in the preview open as plain text.
