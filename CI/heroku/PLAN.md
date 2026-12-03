# Isolated Heroku containers

Implement the agreed three-app topology without changing Compose or canonical
database migrations. Use a separate Tika image with a loopback-only Java parser
and a public, bearer-token-protected Node gateway. Add optional TIKA_API_TOKEN
support to the backend; an unset token preserves local requests.

Create a Heroku-only Prisma migration profile: retain application DDL and
constraints, remove only known group-role grants, keep PUBLIC denied access to
API-key storage. Keep its migration history separate from local deployments.
Reject unrecognized role SQL rather than silently deleting it.

Verify gateway authorization, routing, request limits and failure handling using
real local HTTP servers; verify token forwarding and local requests in backend
tests. Test migration generation and apply it to a disposable database when
available. Add image validation to CI without publishing or deploying.

Document Postgres provisioning, config vars, separate image builds, release order,
and the Heroku router timeout. Docker startup remains to be verified if Docker
is unavailable locally. Do not provision paid resources or deploy automatically.
