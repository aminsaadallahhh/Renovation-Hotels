// Applies the SQL migrations (drizzle/) to the database in DATABASE_URL, then seeds the reference data.
// Usage: npm run db:migrate
import { seedReferenceData } from '../src/server/db/seed';
import { openDb } from './db.mts';

const { db, close, kind } = await openDb();
await seedReferenceData(db);
console.log(`Base à jour (${kind === 'neon' ? 'Neon' : 'PGlite local'}).`);
await close();
