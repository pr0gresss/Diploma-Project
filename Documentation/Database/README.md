# Database documentation

| Guide | Contents |
| --- | --- |
| [Database design](DATABASE.md) | Logical schema, ER diagram, data dictionary, constraints, roles, and fixtures |
| [Prisma workflow](PRISMA.md) | Schema editing, reviewed SQL migrations, model notes, and reporting |
| [Database initialization](SETUP.md) | Local PostgreSQL setup and seed commands |
| [Backend integration](BACKEND_INTEGRATION.md) | Backend table usage, database rules, and migration commands |

Run database commands from the repository's `Backend/` folder. The authoritative
sources remain [schema.prisma](../../Backend/prisma/schema.prisma),
[migrations](../../Backend/prisma/migrations/), and
[seed.sql](../../Backend/prisma/seed.sql).

[Documentation index](../README.md)

## Per-user OpenAI credentials

Migration 20261203120000_user_openai_settings adds user_openai_settings. Each
user_id is a primary/foreign key to users with ON DELETE CASCADE. Columns are
ciphertext, nonce, tag, key_version, key_last4, model, credential_version,
created_at and updated_at. AES-256-GCM binds ciphertext to its user/provider/key
version; decryption keys remain in server secrets. API status selects only masked
metadata. The updated_at trigger owns timestamps; credential_version increments
on key replacement.

The table explicitly revokes app_read access despite default reporting grants;
app_write has CRUD and admin has full access. No plaintext key or password-style
key hash is stored. quiz_drafts is the other extension to the original eleven-table
schema; the current Prisma schema contains thirteen tables plus the progress view.

Run npm run prisma:migrate:status and npm run prisma:migrate:deploy from Backend/.
Committed migration files do not mean a given deployment has applied them. Do not
reset populated databases. Check migration status separately for each application environment.
The AI settings smoke test creates, migrates and removes its own disposable database;
it does not migrate the configured application database.
