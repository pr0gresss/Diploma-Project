import { defineConfig } from 'prisma/config';
import { resolve } from 'node:path';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
const database = new URL(process.env.DATABASE_URL);
if (!database.searchParams.has('sslmode')) database.searchParams.set('sslmode', 'require');

export default defineConfig({
  schema: resolve(import.meta.dirname, '../../prisma/schema.prisma'),
  migrations: { path: resolve(import.meta.dirname, '../../prisma/heroku-migrations') },
  datasource: { url: database.toString() },
});
