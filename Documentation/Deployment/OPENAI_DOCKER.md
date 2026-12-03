# Docker startup with per-user OpenAI keys

1. Configure database/JWT/storage values in CI/.env from CI/.env.example.
2. Provision AI_KEYRING and AI_ACTIVE_KEY_ID following
   [encryption setup](../Backend/AI/LLM_CONFIGURATION.md).
3. Run docker compose --env-file CI/.env up --build -d.
4. Open the website, sign in, and save your own key/model in AI settings.
5. Use Test connection only when you want to send a small billable API request.

The stack contains PostgreSQL, the migration task, Tika, backend, frontend and
nginx. It needs no external login process or shared AI credential. Database
migrations create the encrypted per-user settings table before backend startup.
Keep encryption keys outside Git and preserve them when restoring database backups.
