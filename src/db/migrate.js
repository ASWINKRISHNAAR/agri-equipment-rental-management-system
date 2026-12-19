import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { pool, withTransaction } from './pool.js';

const migrationsDirectory = join(dirname(fileURLToPath(import.meta.url)), '../../migrations');

try {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);

  const migrations = (await readdir(migrationsDirectory))
    .filter((filename) => /^\d+_[\w-]+\.sql$/.test(filename))
    .sort();
  const { rows } = await pool.query('SELECT filename FROM schema_migrations');
  const applied = new Set(rows.map((row) => row.filename));
  let count = 0;

  for (const filename of migrations) {
    if (applied.has(filename)) continue;
    const sql = await readFile(join(migrationsDirectory, filename), 'utf8');
    await withTransaction(async (client) => {
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [filename]);
    });
    console.log(`applied ${filename}`);
    count += 1;
  }

  if (count === 0) console.log('migrations up to date');
} catch (error) {
  console.error('Migration failed:', error);
  process.exitCode = 1;
} finally {
  await pool.end();
}