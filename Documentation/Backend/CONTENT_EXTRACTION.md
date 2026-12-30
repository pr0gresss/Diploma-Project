# Apache Tika content extraction

For a backend running on the host with Tika published on port 9998, set
`TIKA_URL=http://127.0.0.1:9998` in `Backend/.env` and restart the backend.
The full Docker stack sets `TIKA_URL=http://tika:9998` automatically. An unset
`TIKA_URL` leaves PDF and Office jobs queued while UTF-8 TXT, MD and CSV jobs continue. `TIKA_TIMEOUT_MS` defaults to 60000.

For a protected Heroku parser, use its HTTPS origin and set `TIKA_API_TOKEN` to
the same 32-256-character URL-safe token configured on the Tika app. The worker
adds a bearer header only when this optional setting exists. Local Compose keeps
using its private parser without authentication. See the [Heroku profile](../Deployment/HEROKU.md)
and [complete environment reference](../Deployment/ENVIRONMENT.md).

The worker checks for interrupted jobs once a minute, even when Tika is disabled.
Jobs still RUNNING after 15 minutes become FAILED; expired extraction also marks
the material FAILED so its owner can retry. Expired generation leaves a READY
material unchanged. This window exceeds the configured parser/provider timeouts
and storage retry budget. Set `PROCESSING_WORKER_ENABLED=false` to disable all
polling and recovery in test processes or utility scripts.

New output keys are unique per attempt:
`materials/{materialId}/extractions/{jobId}.txt`. Existing extracted objects remain
readable through their saved keys. Late or failed attempts cannot overwrite the
output of a newer attempt. Failed publication removes confirmed unreferenced
output; ambiguous database failures retain the object for reconciliation.

Material and workspace deletion returns 409 while a child job is RUNNING.
Queued uploads remain deletable. Cleanup keys are collected in the transaction
that deletes the records; external storage calls run after that transaction.

After schema changes, run `npm run prisma:generate` and `npm run prisma:migrate:deploy`
before building or starting the backend. Uploading any supported material creates a queued job;
the worker moves the material through PROCESSING to READY or FAILED. Successful
text is saved in private object storage; PostgreSQL stores its object key. Text is served through the
authenticated `GET /materials/:materialId/text` endpoint. Image-only documents
require OCR support in the Tika image; empty extracted text is treated as failure.

Those migration commands use the canonical local profile. Heroku has a separate
release image and checksum history; do not mix the profiles. The protected gateway
permits one extraction at a time and uses a 27-second deadline to stay below the
router window; long parses can fail even though local Tika permits a longer call.

Run `npm run test:tika` with PostgreSQL and Tika available to verify all eight formats, text persistence, ownership and corrupt-document failure.
The smoke check uses disposable database records and isolated local storage and
manually claims only its own jobs; it does not exercise the global queue claim SQL.
Use `npm run test:tika:r2` to run the same check against the configured private R2
bucket instead of local storage. It removes only its disposable fixtures afterward.


[Backend reference](README.md)

## File access

Apply migration 20261230120000_material_formats before enabling new uploads. The authenticated GET routes under /materials/{materialId} check ownership before reading private storage. The download route returns the original attachment. The preview route serves PDF, plain UTF-8 text or a converted Office PDF. Neither depends on extraction status.

Compose runs a private LibreOffice service on an internal network. It uses a fresh profile for each conversion, disables macro execution, and limits conversion to 20 seconds and 20 MiB of output. The backend caches the PDF as materials/{id}/preview.pdf until material or workspace deletion. The Heroku backend uses its authenticated parser gateway by default. If no conversion service is configured or conversion fails, the client can use the existing text route. Run npm run test:tika with PREVIEW_URL configured to exercise conversion and caching.
