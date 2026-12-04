# Automated Heroku releases

The active workflow now deploys green main pushes automatically. Manual dispatch
has a `deploy` boolean (default false); deployment is allowed only from main or
feature/deployment. Other feature pushes, PRs and version tags validate only.
Production audit findings block every deployment, including manual feature runs.

## One-time setup

Create the GitHub environment `production` without required reviewers. Add:

| Kind | Names |
| --- | --- |
| Environment secrets | HEROKU_API_KEY, TIKA_API_TOKEN |
| Environment variables | HEROKU_BACKEND_APP, HEROKU_FRONTEND_APP, HEROKU_TIKA_APP, BACKEND_ORIGIN, FRONTEND_ORIGIN, TIKA_ORIGIN |

Use the three existing container-stack apps, with an allocated web dyno on each.
Origins must be HTTPS service origins, with no path/query/credentials. The Tika
secret must match the backend and Tika Config Vars. Disable Heroku's independent
GitHub auto-deployment so releases have a single owner. Configure the attached
empty Postgres and all other application secrets using [the runbook](HEROKU.md).
The workflow does not provision paid resources, scale dynos or rotate Config Vars.

For brand-new apps without a web formation, first perform the initial manual
image release using the runbook and allocate the chosen web dyno size in Heroku.
Only then enable automatic deployment. The preflight deliberately rejects missing
or zero-sized web formations rather than making an implicit paid allocation.

## What executes

All six existing image validations run. The four deployable images are loaded,
exported as Docker archives and retained as Actions artifacts for one day. The
deploy job loads those exact images without rebuilding, records image IDs,
pushes to the private Heroku registry and checks Docker Schema 2 manifests.
Attestations are disabled for the Docker export. No public image registry is used.

Only the deploy job receives production secrets. A shared non-cancelling
concurrency group serializes its entire push/release sequence; workflow-level
groups keep later CI runs from cancelling an in-progress deployment. GitHub may
replace older pending jobs with newer pending jobs; running releases are not
automatically cancelled. Do not manually change app configuration during rollout.
After obtaining the deployment lock, automatic main runs compare their commit
with the current remote main head and skip stale commits before pushing images.

1. Preflight app access, stack, allocated web dynos and required configuration;
   record previous release versions.
2. Push all four images before intentionally changing a running release.
3. Release Tika and wait for release success/new dyno startup. Check unauthenticated
   401 and authenticated extraction of synthetic text.
4. Release backend web + release together. Wait for successful migrations/new
   dyno and public GET /health (bounded SELECT 1, sanitized 200/503).
5. Release frontend; verify Angular root and /api/health reverse proxy.

Each release/readiness poll is bounded to five minutes. Unexpected multiple new
release IDs stop automation instead of following a concurrent external release.
No production users/documents are created and no OpenAI inference is invoked.

## Failure and recovery

The workflow stops at the failed stage. Earlier successful app releases remain;
there is no atomic release across apps or automatic rollback. Summaries record
commit, image IDs, previous/new release versions and manual recovery instructions.
For first deployment there is no previous version to roll back to. Production
migration history is never reset, baselined or rewritten automatically.

Use Heroku release logs to diagnose failed migrations. Inspect the captured
previous release and schema compatibility before running the summary's rollback
command. Code rollback does not undo SQL or object writes. Prefer a forward fix
when database changes prevent safe rollback.

After initial app/dyno bootstrap, dispatch CI from feature/deployment with deploy enabled. After success,
verify the website and study flows manually, then merge to main. Missing secrets,
unresolved audit findings, image incompatibility or failed readiness must block
the rollout rather than be bypassed.
