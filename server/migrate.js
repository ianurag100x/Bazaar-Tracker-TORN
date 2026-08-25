import { migrateCsvData } from './dbStore.js';
import { closeDb } from './db.js';

try {
  const counts = await migrateCsvData();
  console.log('CSV → PostgreSQL migration complete:', counts);
} catch (error) {
  console.error('CSV → PostgreSQL migration failed:', error);
  process.exitCode = 1;
} finally {
  await closeDb();
}
